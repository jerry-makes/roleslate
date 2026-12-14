const node=(parent,tag,text,cls)=>{
 const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;
};
const unique=(rows)=>[...new Map(rows.map(row=>[row.id,row])).values()];
const experienceLink=(parent,row)=>{
 const link=node(parent,'a',row.title||'查看我的经历','ui-action-link secondary small');
 link.href='/profile?'+new URLSearchParams({experience:row.experienceId});
};
export function factChangePanel(parent,changes){
 if(!changes)return null;
 const panel=node(parent,'section',undefined,'fact-correction-panel');
 const corrected=unique(changes.corrected.map(change=>change.current));
 if(corrected.length){
  node(panel,'h3','已更正的经历依据');
  for(const row of corrected){
   const quote=node(panel,'div',undefined,'roles-source-row');
   node(quote,'blockquote',row.text);experienceLink(quote,row);
  }
  const originals=node(panel,'details');
  node(originals,'summary','查看更正前的原始依据');
  for(const row of unique(changes.corrected.map(change=>change.original))){
   const quote=node(originals,'div',undefined,'roles-source-row');
   node(quote,'blockquote',row.text);experienceLink(quote,row);
  }
 }
 if(changes.retained?.length){
  node(panel,'h3','仍适用的经历依据');
  for(const row of changes.retained){
   const quote=node(panel,'div',undefined,'roles-source-row');
   node(quote,'blockquote',row.text);experienceLink(quote,row);
  }
 }
 if(changes.needsReview.length){
  node(panel,'h3','有经历待核实');
  node(panel,'p','这些记录的说法不一致，核实前不作为当前依据。');
  const sources=node(panel,'details');
  node(sources,'summary','查看待核实的原始记录');
  for(const row of unique(changes.needsReview)){
   const quote=node(sources,'div',undefined,'roles-source-row');
   node(quote,'blockquote',row.text);experienceLink(quote,row);
  }
 }
 return panel;
}
