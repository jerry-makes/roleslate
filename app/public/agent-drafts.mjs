// Drafts belong to one local profile. Both assistant entries can be open at once.
export function agentDrafts(profileKey){
 const storageKey='career-agent-drafts-v1:'+profileKey;
 const drafts=new Map();
 drafts.storageSafe=true;
 function sync(){
  if(!drafts.storageSafe)return;
  try{
   const rows=JSON.parse(localStorage.getItem(storageKey)??'[]');
   if(!Array.isArray(rows))return;
   drafts.clear();
   for(const row of rows){
    if(Array.isArray(row)&&typeof row[0]==='string'&&typeof row[1]==='string')Map.prototype.set.call(drafts,row[0],row[1]);
   }
  }catch{/* Keep the in-memory draft if the last write could not be read. */}
 }
 function persist(){
  try{localStorage.setItem(storageKey,JSON.stringify([...drafts]));drafts.storageSafe=true;}
  catch{drafts.storageSafe=false;}
 }
 sync();
 globalThis.addEventListener?.('storage',event=>{if(event.key===storageKey)sync();});
 drafts.occupiedIds=()=>{
  sync();
  const ids=new Set();
  for(const [key,value] of drafts){
   if(!value)continue;
   // Recovery keys wrap the original key and append the turn ID.
   const owner=key.startsWith('failed:')?key.slice(7,key.lastIndexOf(':')):key;
   const id=owner.slice(owner.lastIndexOf(':')+1);
   if(id&&id!=='new')ids.add(id);
  }
  return [...ids];
 };
 drafts.set=(key,value)=>{sync();Map.prototype.set.call(drafts,key,value);persist();return drafts;};
 drafts.delete=key=>{sync();const deleted=Map.prototype.delete.call(drafts,key);persist();return deleted;};
 return drafts;
}
