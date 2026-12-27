type DescriptionToken =
  | {text: string; node: Node; index: number}
  | {text: '\n'; node?: undefined; index?: undefined};

// Keep an edit on its original description ID; native block breaks are individual points.
export function writePoints(field: HTMLElement, text: string) {
 const lines=text.replaceAll('\r','').split('\n');
 field.replaceChildren(...lines.map(line=>{
  const row=field.ownerDocument.createElement('div');
  row.className='resume-block resume-bullet';
  if(line)row.textContent=line;else row.append(field.ownerDocument.createElement('br'));
  return row;
 }));
 field.classList.remove('ro-bare-point');
}

export function bindPoints(field: HTMLElement, onEdit: (value: string) => void) {
 const doc=field.ownerDocument;
 const sync=()=>{
  for(const row of field.children)if(row.tagName==='DIV')row.classList.add('resume-block','resume-bullet');
  field.classList.toggle('ro-bare-point',!field.firstElementChild||field.firstChild?.nodeType===3||field.firstChild?.nodeName==='BR');
  const text=field.innerText.replaceAll('\r','');
  onEdit(text.trim()?text:'');
 };
 field.oninput=sync;
 field.onbeforeinput=e=>{
  if(e.inputType==='insertLineBreak'){e.preventDefault();doc.execCommand('insertParagraph');}
  else if(e.inputType.startsWith('format')||e.inputType==='insertOrderedList'||e.inputType==='insertUnorderedList')e.preventDefault();
 };
 field.onpaste=e=>{e.preventDefault();doc.execCommand('insertText',false,e.clipboardData!.getData('text/plain'));};
 field.ondrop=e=>{
  const text=e.dataTransfer!.getData('text/plain');
  e.preventDefault();if(!text)return;
  const range=doc.caretRangeFromPoint(e.clientX,e.clientY);
  if(!range||!field.contains(range.startContainer))return;
  const selection=doc.getSelection()!;selection.removeAllRanges();selection.addRange(range);
  doc.execCommand('insertText',false,text);
 };
 field.onblur=()=>{
  if([...field.childNodes].some(n=>n.nodeName!=='DIV'))writePoints(field,field.innerText);
 };
}

// Compare the rendered descriptions without adding markup to the editable text.
const wordSegments=new Intl.Segmenter('zh',{granularity:'word'});
function descriptionTokens(field: Element) {
 const tokens: DescriptionToken[]=[];
 for(const [i,row] of [...field.children].entries()){
  if(i)tokens.push({text:'\n'});
  const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
   for(const {segment,index} of wordSegments.segment((node as Text).data))tokens.push({text:segment,node,index});
  }
 }
 return tokens;
}
function changedTokens(left: DescriptionToken[], right: DescriptionToken[]) {
 let start=0,a=left.length,b=right.length;
 while(start<a&&start<b&&left[start].text===right[start].text)start++;
 while(a>start&&b>start&&left[a-1].text===right[b-1].text){a--;b--;}
 const l=left.slice(start,a),r=right.slice(start,b);
 // For very large unrelated edits, mark only provably unique changes without quadratic allocation.
 if(l.length*r.length>250000){
  const old=new Set(l.map(x=>x.text)),next=new Set(r.map(x=>x.text));
  return [l.filter(x=>!next.has(x.text)),r.filter(x=>!old.has(x.text))];
 }
 const stride=r.length+1,lengths=new Uint32Array((l.length+1)*stride);
 for(let i=l.length-1;i>=0;i--)for(let j=r.length-1;j>=0;j--){
  const k=i*stride+j;
  lengths[k]=l[i].text===r[j].text?1+lengths[k+stride+1]:Math.max(lengths[k+1],lengths[k+stride]);
 }
 const removed: DescriptionToken[]=[],added: DescriptionToken[]=[];
 let i=0,j=0;
 while(i<l.length||j<r.length){
  if(i<l.length&&j<r.length&&l[i].text===r[j].text){i++;j++;continue;}
  if(j===r.length||i<l.length&&lengths[(i+1)*stride+j]>=lengths[i*stride+j+1])removed.push(l[i++]);
  else added.push(r[j++]);
 }
 return [removed,added];
}
export function compareDescriptions(original: HTMLElement, result: HTMLElement) {
 const layers=globalThis.CSS?.highlights;
 if(!layers)return ()=>{};
 const sets=[new Highlight(),new Highlight()];
 const names=['ro-removed','ro-added'];
 const originals=new Map([...original.querySelectorAll<HTMLElement>('[data-source-bullet]')].map(el=>[el.dataset.sourceBullet,el]));
 const cleanups: (()=>void)[]=[];
 for(const field of result.querySelectorAll<HTMLElement>('[data-resume-bullet-id]')){
  const source=originals.get(field.dataset.resumeBulletId);
  if(!source)continue;
  let ranges: Range[][]=[[],[]];
  const clear=()=>{ranges.forEach((part,i)=>part.forEach(range=>sets[i].delete(range)));ranges=[[],[]];};
  const paint=()=>{
   clear();
   const diff=changedTokens(descriptionTokens(source),descriptionTokens(field));
   diff.forEach((part,i)=>{for(const token of part){
    if(!token.node||!token.text.trim())continue;
    const range=new Range();range.setStart(token.node,token.index);range.setEnd(token.node,token.index+token.text.length);
    sets[i].add(range);ranges[i].push(range);
   }});
  };
  paint();field.addEventListener('input',clear);field.addEventListener('blur',paint);
  cleanups.push(()=>{field.removeEventListener('input',clear);field.removeEventListener('blur',paint);});
 }
 sets.forEach((set,i)=>layers.set(names[i],set));
 return ()=>{cleanups.forEach(fn=>fn());sets.forEach((set,i)=>{if(layers.get(names[i])===set)layers.delete(names[i]);});};
}
