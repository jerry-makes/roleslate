const fail=code=>{throw Error(code)};
export const isText=(x,max=Infinity)=>typeof x==='string'&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/u.test(x);
export const check=(okay,code='document_invalid')=>{if(!okay)fail(code)};
export function section(raw,id){
 check(raw&&isText(raw.heading)&&['text','table','qa'].includes(raw.type));
 const result={id,heading:raw.heading,type:raw.type};
 if(raw.type==='qa'){check(isText(raw.answer));result.answer=raw.answer}
 if(raw.type==='text'){check(isText(raw.body));result.body=raw.body}
 if(raw.type==='table'){
  check(Array.isArray(raw.rows)&&raw.rows.length>=1);
  const width=raw.rows[0]?.length;
  check(width>=1&&raw.rows.every(row=>Array.isArray(row)&&row.length===width&&row.every(c=>isText(c))));
  result.rows=raw.rows.map(row=>[...row]);
 }
 return result;
}
export function validStoredDocument(d){
 check(d&&typeof d.id==='string'&&typeof d.sessionId==='string'&&isText(d.title)&&Number.isSafeInteger(d.revision)&&d.revision>0&&['summary','qa'].includes(d.kind));
 check(Array.isArray(d.sections)&&d.sections.length>0&&Array.isArray(d.exports));
 for(const s of d.sections){check(typeof s.id==='string'&&(d.kind==='qa')===(s.type==='qa'));section(s,s.id)}
 return d;
}
