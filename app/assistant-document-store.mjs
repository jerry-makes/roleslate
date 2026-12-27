// @ts-check
import {createHash} from 'node:crypto';
import {check,isText} from './assistant-document-schema.mjs';

/**
 * @typedef {import('../ui/src/agent-store-contract').StoredAgent} StoredAgent
 * @typedef {{readAgent:(key:string)=>Promise<StoredAgent>;
 *   editAgent:(key:string, fn:(state:StoredAgent)=>StoredAgent)=>Promise<unknown>}} ArchiveStore
 * @typedef {{start:number;remove:number;insert:string;beforeHash:string;afterHash:string}} Edit
 * @typedef {{id:string;sectionId?:string;field:string;row?:number;column?:number;
 *   before?:string;value?:string;change?:Edit}} Input
 */
/** @param {string} code @returns {never} */
function fail(code){throw Error(code)}
/** @param {unknown} value @returns {value is number} */
function index(value){return Number.isSafeInteger(value);}

/** @param {StoredAgent} state @param {string|null} id */
export function findStoredDocument(state,id){
  return state.documents?.find(d=>d.id===id)??fail('document_missing');
}

// The HTTP handler receives only these two read operations.
/** @param {Pick<ArchiveStore,"readAgent">} store */
export function assistantDocumentArchive(store){
 /** @param {string} key @param {string|null} id */
 async function get(key,id){return findStoredDocument(await store.readAgent(key),id)}
 /** @param {string} key */
 async function list(key){return ((await store.readAgent(key)).documents??[]).map(({id,sessionId,title,kind,updatedAt,exports})=>({id,sessionId,title,kind,updatedAt,exports})).reverse()}
 return {list,get};
}

/** @template {string|number} K @param {Record<K,string>} record @param {K} key */
function slot(record,key) {
  return {
    read:()=>record[key],
    /** @param {string} value */
    write(value){record[key]=value;}
  };
}

// Kept for existing direct service callers, separate from the read-only routes.
/** @param {Pick<ArchiveStore,"editAgent">} store */
export function documentEditor(store){
 /** @param {string} key @param {Input} input */
 return async function edit(key,{id,sectionId,field,row,column,before,value,change}){
  if(change!==undefined)check(change&&before===undefined&&value===undefined&&Number.isSafeInteger(change.start)&&change.start>=0&&Number.isSafeInteger(change.remove)&&change.remove>=0&&typeof change.insert==='string'&&/^[0-9a-f]{64}$/.test(change.beforeHash)&&/^[0-9a-f]{64}$/.test(change.afterHash));
  else check(isText(value)&&typeof before==='string');
  let saved;
  await store.editAgent(key,a=>{
   const d=findStoredDocument(a,id),s=d.sections.find(s=>s.id===sectionId);
   /** @type {{read:()=>string;write:(value:string)=>void}} */
   let cell;
   if(field==='title'&&!sectionId)cell=slot(d,'title');
   else if(s&&field==='heading')cell=slot(s,'heading');
   else if(field==='body'&&s?.type==='text')cell=slot(s,'body');
   else if(field==='answer'&&s?.type==='qa')cell=slot(s,'answer');
   else if(s?.type==='table'&&field==='cell'&&index(row)&&index(column)&&
      typeof s.rows[row]?.[column]==='string'){
     cell=slot(s.rows[row],column);
   }else fail('document_invalid');
   const current=cell.read();
   if(change!==undefined){
     const {start,remove,insert,beforeHash,afterHash}=change;
     /** @param {string} text */
     const hash=text=>createHash('sha256').update(text).digest('hex');
     const actual=hash(current);
     if(actual===afterHash)value=current;
     else {
       check(actual===beforeHash,'document_conflict');
       check(start<=current.length && remove<=current.length-start);
       value=current.slice(0,start)+insert+current.slice(start+remove);
       check(isText(value)&&hash(value)===afterHash);
     }
   }else check(current===before||current===value,'document_conflict');
   if(current!==value){
    cell.write(/** @type {string} */ (value));d.revision++;d.updatedAt=new Date().toISOString();
    if(field==='title'||field==='heading'){
     const session=a.sessions.find(session=>session.id===d.sessionId);
     for(const message of session?.messages??[])if(message.documentId===d.id&&message.role==='assistant'){
      message.documentTitle=d.title;message.weekHeading=d.sections.some(s=>s.heading==='本周行动'&&s.type==='text');
     }
    }
   }saved={revision:d.revision};return a;
  });return saved;
 };
}
