// @ts-check
/**
 * @typedef {import('../profile-checkpoint-contract').BrowserDraft} Saved
 * @typedef {import('../profile-checkpoint-contract').DraftRow} Row
 * @typedef {import('../profile-checkpoint-contract').DraftGroup} Group
 * @typedef {import('../profile-checkpoint-contract').StoredProposal} Proposal
 * @typedef {import('../profile-checkpoint-contract').RemoteDraft} Remote
 */
// Split only before an explicitly named experience. Ordinary paragraphs, action
// headings, and a single long experience stay intact, even above the target.
/** @param {string} material */
export function importBatch(material){
 const target=64*1024;
 if(material.length<=target)return {part:material,remainder:''};
 const headings=/^(?:#{1,2}[ \t]+)?(?:第[一二三四五六七八九十\d]+段经历|工作经历|实习经历|教育经历|项目经历|校园经历|志愿经历|竞赛经历|组织经历)[ \t]*(?:[：:「【][^\r\n]+)$/gm;
 const matches=[...material.matchAll(headings)];
 const names=matches.map(m=>m[0].replace(/^.*?[：:「【]/,'').trim());
 const starts=matches.map(m=>m.index);
 if(starts.length<2||new Set(names).size!==names.length||names.some(s=>/^(?:续|同上|补充)|[（(]续[）)]$/.test(s)))return {part:material,remainder:''};
 const next=starts.slice(1);
 const boundary=next.findLast(start=>start<=target)??next[0];
 return {part:material.slice(0,boundary),remainder:material.slice(boundary)};
}

const payloadDatabase='workbench-organizer-import-drafts';
/** @template T @param {IDBTransactionMode} mode @param {(store:IDBObjectStore)=>IDBRequest<T>} operation @returns {Promise<T>} */
async function payloadRequest(mode,operation){
 const db=await /** @type {Promise<IDBDatabase>} */(new Promise((resolve,reject)=>{
  const opening=indexedDB.open(payloadDatabase,1);
  opening.onupgradeneeded=()=>opening.result.createObjectStore('payloads');
  opening.onerror=()=>reject(opening.error);opening.onsuccess=()=>resolve(opening.result);
 }));
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('payloads',mode),request=operation(tx.objectStore('payloads'));
  tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>reject(tx.error??Error('draft_write_failed'));
 });}finally{db.close();}
}
/** @param {string} key @returns {string|null|undefined} */
function payloadOf(key){try{return JSON.parse(/** @type {string} */(localStorage.getItem(key)))?.payloadKey;}catch{return null;}}
/** @param {string|null|undefined} id */
function forgetPayload(id){if(id)void payloadRequest('readwrite',s=>s.delete(id)).catch(()=>{});}
/** @param {string} key */
export function removeOrganizerCheckpoint(key){const id=payloadOf(key);localStorage.removeItem(key);forgetPayload(id);}
/** @param {string} key @param {Saved} saved @param {()=>void} check */
export async function writeOrganizerCheckpoint(key,saved,check){
 const previous=payloadOf(key),json=JSON.stringify(saved);
 if(saved.mode!=='import'||json.length<128*1024){check();localStorage.setItem(key,json);forgetPayload(previous);return;}
 const id=key+':'+crypto.randomUUID();
 await payloadRequest('readwrite',s=>s.put(saved,id));
 try{
  check();
  const {draftId,mode,updatedAt,filename,proposalId,recoveredFrom}=saved;
  localStorage.setItem(key,JSON.stringify({draftId,mode,updatedAt,filename,proposalId,recoveredFrom,material:saved.material.slice(0,300),payloadKey:id}));
 }catch(e){forgetPayload(id);throw e;}
 forgetPayload(previous);
}
/** @param {Saved & {payloadKey:string}} saved @returns {Promise<Saved>} */
export async function readOrganizerCheckpoint(saved){
 const payload=await payloadRequest('readonly',s=>s.get(saved.payloadKey));
 if(!payload||payload.draftId!==saved.draftId)throw Error('draft_read_failed');
 return payload;
}

// The proposal ID links an editor checkpoint to the reviewed AI output.
// New rounds have an explicit workflow ID. Legacy rounds require source and owner evidence.
/** @param {readonly Proposal[]} proposals */
export function organizationDraftGroups(proposals) {
 /** @type {Map<string,Group>} */
 const groups=new Map();
 /** @type {Map<string,string>} */
 const byProposal=new Map();
 for(const p of proposals){
  let id=p.draftId;
  if(!id&&p.candidate?.organizationAnswers?.length){
   const owners=new Set(p.candidate.organizationAnswers.map(a=>a.owner)),parents=proposals.filter(old=>old!==p&&byProposal.has(old.id)&&
    p.sourceText.startsWith(old.sourceText+'\n\n补充问题：')&&old.candidate?.experiences?.some(e=>owners.has(e.id))&&
    (p.analysisOrigin?.evidenceId??null)===(old.analysisOrigin?.evidenceId??null));
   const roots=new Set(parents.map(old=>byProposal.get(old.id)));if(roots.size===1)id=roots.values().next().value;
  }
  id??=p.id;byProposal.set(p.id,id);
  if(!groups.has(id))groups.set(id,{id,proposals:[],closed:false});
  const row=/** @type {Group} */(groups.get(id));row.proposals.push(p);row.latest=p;
  if(p.status!=='pending')row.closed=true;
 }
 return {groups,byProposal};
}

/** @param {string|undefined} value */
export function draftTime(value){
 if(!value||!Number.isFinite(Date.parse(value)))return '时间未知';
 return new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(value));
}
/** @param {Pick<Storage,"length"|"key"|"getItem">} storage @param {string} base @param {Proposal[]|undefined} proposals @param {string[]} [retiredIds] @param {import("../profile-checkpoint-contract").DraftMode|null} [entry] @param {Remote[]} [importDrafts] */
export function organizerDraftList(storage,base,proposals,retiredIds=[],entry=null,importDrafts=[]) {
 const retired=new Set(retiredIds);
 const {groups,byProposal}=organizationDraftGroups(proposals??[]);
 /** @type {Map<string,Row>} */
 const rows=new Map();
 const prefix=base+':entry:';
 for(const group of groups.values())if(!entry&&!group.closed)rows.set(group.id,{id:group.id,proposal:group.latest,keys:[]});
 if(entry==='import')for(const group of groups.values()){
  // A reviewed batch may leave raw, unsent material for the next explicit click.
  const carry=group.proposals.find(p=>p.importParent);
  if(!carry||group.closed||retired.has(group.id)||storage.getItem(base+':closed:'+group.id))continue;
  rows.set(group.id,{id:group.id,proposal:carry,keys:[],saved:{material:carry.sourceText,mode:'import',updatedAt:carry.createdAt,step:'source'}});
 }
 for(const saved of importDrafts){
   if(!entry||(saved.mode??'import')!==entry)continue;
   const group=groups.get(saved.id),proposal=group?.proposals.find(r=>r.id===saved.proposalId&&r.status==='pending');
   if(group?.closed||retired.has(saved.id))continue;
   rows.set(saved.id,{id:saved.id,saved,proposal,remoteVersion:saved.version,keys:[]});
 }
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);if(key!==base&&!key?.startsWith(prefix))continue;
  /** @type {Saved} */
  let saved;try{saved=JSON.parse(/** @type {string} */(storage.getItem(key)));}catch{continue;}
  if(!saved||typeof saved.material!=='string'||!saved.material.trim()&&!saved.proposalId&&!saved.manual)continue;
  const linked=proposals?.find(p=>p.id===saved.proposalId);
  const mode=saved.mode??linked?.draftMode;
  if(entry&&(mode!==entry||linked?.analysisOrigin||linked?.draftMode&&linked.draftMode!==entry))continue;
  const root=byProposal.get(/** @type {string} */(saved.proposalId))??saved.draftId??(key===base?'legacy-local':(/** @type {string} */(key)).slice(prefix.length));
  const recovered=Array.isArray(saved.recoveredFrom)?saved.recoveredFrom.filter(id=>typeof id==='string'):[];
  if(groups.get(root)?.closed||[root,saved.proposalId,...recovered].some(id=>id&&(retired.has(id)||storage.getItem(base+':closed:'+id))))continue;
  if(saved.proposalId&&!byProposal.has(saved.proposalId)){
   if(!proposals||!saved.material.trim()||groups.has(root))continue;
   // The raw material survived, but its review, answers and selections have no verified owner.
   recovered.push(saved.proposalId);
   const {material,filename,mode,updatedAt,payloadKey,draftId}=saved;
   saved={material,filename,mode,updatedAt,payloadKey,draftId,step:'source'};
  }
  /** @type {Row} */
  const row=rows.get(root)??{id:root,keys:[],...(linked?.status==='pending'?{proposal:linked}:{})};row.keys.push(/** @type {string} */(key));
  if(recovered.length)row.recoveredFrom=[...new Set([...(row.recoveredFrom??[]),...recovered])];
  if(entry){
   /** @param {string|undefined} value */
   const time=value=>Number.isFinite(Date.parse(/** @type {string} */(value)))?Date.parse(/** @type {string} */(value)):-Infinity;
   const newer=!row.saved||time(saved.updatedAt)>time(row.saved.updatedAt)||time(saved.updatedAt)===time(row.saved.updatedAt)&&time(linked?.createdAt)>=time(row.proposal?.createdAt);
   if(newer){row.saved=saved;row.proposal=linked?.status==='pending'?linked:undefined;}
  }else if(!row.proposal||row.proposal.id===saved.proposalId){
   if(!row.saved||(saved.updatedAt??'')>=(row.saved.updatedAt??''))row.saved=saved;
  }
  rows.set(root,row);
 }
 const sorted=[...rows.values()].sort((a,b)=>(b.saved?.updatedAt??b.proposal?.createdAt??'').localeCompare(a.saved?.updatedAt??a.proposal?.createdAt??'')||a.id.localeCompare(b.id));
 /** @type {Map<string,Row[]>} */
 const titles=new Map();
 for(const row of sorted){
  const material=row.saved?.material??row.proposal?.sourceText??'';
  row.label=row.saved?.manual?.title||row.proposal?.candidate.experiences?.[0]?.title||(row.saved?.filename!=='自然语言描述'&&row.saved?.filename)||material.trim().split(/\r?\n/)[0]||'未命名草稿';
  if(!titles.has(row.label))titles.set(row.label,[]);
  (/** @type {Row[]} */(titles.get(row.label))).push(row);
 }
 for(const peers of titles.values()){
  if(peers.length<2)continue;
  const excerpts=peers.map(row=>(row.saved?.material??row.proposal?.sourceText??'').split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&s!==row.label).map(s=>[...s].slice(0,20).join('')));
  const used=new Set();
  for(const [i,row] of peers.entries()){
   let suffix=excerpts[i].find(s=>excerpts.every((parts,j)=>j===i||!parts.includes(s)));
   const excerpt=suffix;
   if(!suffix){const at=row.saved?.updatedAt??row.proposal?.createdAt;suffix=at?draftTime(at):'';}
   const baseSuffix=suffix;
   for(let serial=1;!suffix||used.has(suffix);serial++)suffix=[baseSuffix,'草稿 '+serial].filter(Boolean).join(' ');
   used.add(suffix);row.qualifiedLabel=row.label+'（'+suffix+'）';
   row.displayLabel=excerpt||!baseSuffix?row.qualifiedLabel:suffix===baseSuffix?row.label:row.label+'（'+suffix.slice(baseSuffix.length).trim()+'）';
  }
 }
 return sorted;
}

export const draftBase=()=> 'career-organizer-draft:'+localStorage.getItem('career-profile-local-key')+':general';
export const draftEpoch=()=>localStorage.getItem(draftBase()+':generation')??'';
/** @param {string[]} [experienceIds] */
export function clearExperienceDrafts(experienceIds=[]){
 const prefix='career-organizer-draft:'+localStorage.getItem('career-profile-local-key')+':',epochKey=draftBase()+':generation';
 localStorage.setItem(epochKey,crypto.randomUUID());
 const legacy='career-organization-review-draft:'+localStorage.getItem('career-profile-local-key')+':';
 const owners=new Set(['general',...experienceIds]);
 for(const key of Object.keys(localStorage)){
  const namespace=key.startsWith(prefix)?prefix:key.startsWith(legacy)?legacy:null;
  if(namespace&&key!==epochKey&&owners.has(key.slice(namespace.length).split(':')[0]))removeOrganizerCheckpoint(key);
 }
}
/** @param {HTMLElement} parent @param {()=>Promise<unknown>} save @param {{title?:string;message?:string}} [options] */
export async function draftDecision(parent,save,{title='保存这份草稿？',message}={}){
 const {chooseAction}=await import('./ui-surfaces.mjs');
 const choice=await chooseAction({parent,title,message,actions:[{label:'放弃修改',value:'discard',danger:true},{label:'存为草稿',value:'save',primary:true}]});
 if(choice==='save')await save();
 return choice==='save'||choice==='discard';
}
// Replay the original control after the editor has finished the user's explicit decision.
/** @param {()=>boolean} active @param {()=>Promise<boolean>} leave */
export function guardDraftLinks(active,leave){
 const controller=new AbortController();
 let forwarding=false,pending=false;
 /** @param {()=>unknown} go */
 async function confirmExit(go){
  if(pending)return;pending=true;
  try{if(await leave()){forwarding=true;try{go();}finally{forwarding=false;}}}finally{pending=false;}
 }
 document.addEventListener('click',e=>{
  const link=/** @type {HTMLAnchorElement|null} */((/** @type {Element} */(e.target)).closest('a[href]'));
  if(forwarding||!active()||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||!link||link.target==='_blank'||link.origin!==location.origin||link.closest('dialog[open]'))return;
  e.preventDefault();e.stopImmediatePropagation();void confirmExit(()=>link.click());
 },{capture:true,signal:controller.signal});
 document.addEventListener('keydown',e=>{
  if(!active()||document.querySelector('dialog[open] dialog[open],#ui-confirm-dialog[open]')||!(e.key==='F5'||(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='r'))return;
  e.preventDefault();e.stopImmediatePropagation();void confirmExit(()=>location.reload());
 },{capture:true,signal:controller.signal});
 window.navigation?.addEventListener('navigate',event=>{
  if(forwarding||!active()||!event.cancelable||!['traverse','reload'].includes(event.navigationType))return;
  const {key,url}=event.destination,type=event.navigationType;
  event.preventDefault();void confirmExit(()=>type==='reload'?location.reload():key?navigation.traverseTo(key):location.assign(url));
 },{signal:controller.signal});
 return ()=>controller.abort();
}
