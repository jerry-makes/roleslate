import type {Original} from './ImportFiles';

type Range={start:number;end:number};
type Span=Range & {row:Original|null};
const normalized=(value:string)=>value.replace(/\r\n?/g,'\n');

// Deduplicate for presentation only. Identical originals stay independently removable.
export function batchText(fileRows:Original[],manualMaterial:string) {
  const seen=new Set<string>();
  const included=fileRows.filter((row):row is Original & {body:string}=>{
    if(row.body===undefined||!row.body.trim()||seen.has(row.body))return false;
    seen.add(row.body);
    return true;
  });
  const spans:Span[]=[];
  let value='';
  function add(row:Original|null,body:string,header='') {
    if(!body)return;
    if(value)value+='\n\n';
    value+=header;
    spans.push({row,start:value.length,end:value.length+body.length});
    value+=body;
  }
  for(const [i,row]of included.entries()) {
    const header=included.length>1?'【原件 '+(i+1)+'：'+row.file.name.replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,80)+'】\n':'';
    add(row,normalized(row.body),header);
  }
  add(null,normalized(manualMaterial));
  return {value,spans};
}

function changedRange(before:string,next:string,selection?:Range|null) {
  let start=0,end=before.length,after=next.length;
  while(start<end&&start<after&&before[start]===next[start])start++;
  while(end>start&&after>start&&before[end-1]===next[after-1]){end--;after--;}
  // Repeated text makes the diff ambiguous. Prefer the editor's actual selection if consistent.
  if(selection) {
    const selectedEnd=selection.end-before.length+next.length;
    if(selection.end-selection.start<=end-start&&selectedEnd>=selection.start&&
      before.slice(0,selection.start)===next.slice(0,selection.start)&&
      before.slice(selection.end)===next.slice(selectedEnd)) {
      return {...selection,after:selectedEnd};
    }
  }
  return {start,end,after};
}

export function captureSourceEdit(material:string,materialSpans:Span[],manualMaterial:string,next:string,selection?:Range|null) {
  if(next===material)return {material,materialSpans,manualMaterial};
  if(!materialSpans.length) {
    return {material:next,materialSpans:next?[{row:null,start:0,end:next.length}]:[],manualMaterial:next};
  }
  const {start,end,after}=changedRange(material,next,selection);
  const delta=after-end;
  const owner=materialSpans.find(span=>start>=span.start&&end<=span.end);
  const remaining:Span[]=[];
  for(const span of materialSpans) {
    if(span===owner)remaining.push({...span,end:span.end+delta});
    else if(span.end<=start)remaining.push(span);
    else if(span.start>=end)remaining.push({...span,start:span.start+delta,end:span.end+delta});
    else {
      if(span.start<start)remaining.push({...span,end:start});
      if(span.end>end)remaining.push({...span,start:after,end:span.end+delta});
    }
  }
  if(!owner&&next.slice(start,after))remaining.push({row:null,start,end:after});
  for(const row of new Set(materialSpans.map(span=>span.row)))if(row)row.body='';
  const spans=remaining.sort((x,y)=>x.start-y.start);
  let manual='';
  for(const span of spans) {
    const part=next.slice(span.start,span.end);
    if(span.row)span.row.body+=part;
    else manual+=part;
  }
  return {material:next,materialSpans:spans,manualMaterial:manual};
}
