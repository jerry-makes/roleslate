// @ts-check
/**
 * @typedef {import('../../ui/src/journey-contract.ts').Application} Application
 * @typedef {import('../../ui/src/journey-contract.ts').JourneyEvent} JourneyEvent
 * @typedef {import('../../ui/src/journey-contract.ts').Round} Round
 * @typedef {import('../../ui/src/journey-contract.ts').FlowStage} FlowStage
 * @typedef {Application | undefined | null} Source
 * @typedef {string | undefined} Key
 * @typedef {{value?:string, stamp?:number, seen:boolean}} StageMark
 * @typedef {{from:Key, to:string, index:number, source:StageMark, target:StageMark, skipped:Array<[string,StageMark]>}} Advance
 */
const fixed=[['following','关注'],['preparing','准备投递'],['applied','已投递'],['assessment','笔试'],['interview','面试'],['offer','Offer']];
/** @param {Source} app */
export const journeyPlan=app=>structuredClone(app?.stage_plan??fixed.map(([id])=>({id,type:id})));
/** @param {Round[]} stages */
export function journeyLabels(stages){const counts=/** @type {Record<string,number>} */ ({}),seen=/** @type {Record<string,number>} */ ({});for(const n of stages)counts[n.type]=(counts[n.type]??0)+1;const number=/** @param {number} n */ n=>n<11?['','一','二','三','四','五','六','七','八','九','十'][n]:String(n);return stages.map(n=>({...n,label:counts[n.type]>1&&n.type==='interview'?number(seen[n.type]=(seen[n.type]??0)+1)+'面':counts[n.type]>1&&n.type==='assessment'?'笔试'+(seen[n.type]=(seen[n.type]??0)+1):fixed.find(([type])=>type===n.type)?.[1]??n.type}));}
/** @param {Source} app */
export function journeyCurrent(app){const plan=journeyPlan(app),saved=plan.find(n=>n.id===app?.current_stage_id);if(saved&&(saved.type===app?.status||app?.status==='closed'))return saved.id;const matches=plan.filter(n=>n.type===(app?.status??'following'));return matches.length===1?matches[0].id:null;}
/** @param {Source} app */
export function journeyPrevious(app){
 const stages=journeyPlan(app),path=/** @type {Key[]} */ (['following']),valid=/** @param {Key} id */ id=>stages.some(n=>n.id===id);
 const enter=/** @param {Key} id */ id=>{if(valid(id)&&path.at(-1)!==id)path.push(id);};
 for(const e of app?.events??[]){
  if(e.type==='start')enter(e.metadata?.stage??'preparing');
  if(e.type==='status')enter(e.metadata?.stage_id??e.metadata?.to);
  if(e.type==='journey'){
   const m=e.metadata;
   if(m.outcome==='reverted'){const index=path.lastIndexOf(m.to_stage_id);if(index>=0)path.splice(index+1);else enter(m.to_stage_id);}
   else if(m.outcome==='advanced'){if(path.at(-1)!==m.to_stage_id)enter(m.stage_id);enter(m.to_stage_id);}
  }
 }
 const current=journeyCurrent(app);return path.at(-1)===current&&path.length>1?path.at(-2):null;
}
/** @param {Source} app @param {Round[]} stages */
export function journeyRemovalSteps(app,stages){
 const previous=journeyPlan(app),draft=/** @type {Application} */ (structuredClone(app??{status:'following',events:[]})),steps=[];let current=journeyCurrent(draft);
 if(current===null&&previous.some(n=>n.type===draft.status&&!stages.some(active=>active.id===n.id)))throw Error('invalid_application_input');
 while(current&&!stages.some(n=>n.id===current)){
  const from=previous.find(n=>n.id===current),toId=journeyPrevious({...draft,stage_plan:previous,current_stage_id:current}),to=previous.find(n=>n.id===toId);if(!from||!['assessment','interview'].includes(from.type)||!to)throw Error('invalid_application_input');
  steps.push({from,to});draft.events??=[];draft.events.push({type:'journey',metadata:{stage_id:from.id,outcome:'reverted',to_stage_id:to.id}});draft.status=to.type;draft.current_stage_id=to.id;current=to.id;
 }
 return steps;
}
/** @param {Round[]} stages @param {Round[]} [previous] */
export function validateJourneyPlan(stages,previous=[]){
 const invalid=()=>{throw Error('invalid_application_input');};
 if(!Array.isArray(stages)||stages.length<4||new Set(stages.map(n=>n?.id)).size!==stages.length||stages.some(n=>!n||Object.keys(n).some(k=>!['id','type'].includes(k))||typeof n.id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(n.id)))invalid();
 for(const [index,type]of /** @type {Array<[number,string]>} */ ([[0,'following'],[1,'preparing'],[2,'applied'],[stages.length-1,'offer']]))if(stages[index].type!==type||stages[index].id!==type)invalid();
 if(stages.slice(3,-1).some(n=>!['assessment','interview'].includes(n.type))||previous.some(old=>stages.some(n=>n.id===old.id&&n.type!==old.type)))invalid();return stages;
}
/** @param {JourneyEvent} e */
const resultEvent=e=>e.type==='stage_result'||e.type==='journey'&&['failed','accepted','declined'].includes(e.metadata?.outcome??'');
/** @param {Source} app */
export function journeyEffectiveEvents(app){
 const events=app?.events??[],cancelled=new Set(events.filter(e=>e.type==='journey'&&e.metadata?.outcome==='result_cancelled').map(e=>e.metadata.cancelled_event_id));
 return events.filter(e=>!resultEvent(e)||!e.id||!cancelled.has(e.id));
}
/** @param {Source} app @returns {FlowStage[]} */
export function journeyFlow(app){
 const stages=journeyLabels(journeyPlan(app)),current=journeyCurrent(app);
 /** @type {Set<Key>} */
 const seen=new Set(['following']);
 /** @type {Map<Key,string>} */
 const results=new Map();
 /** @type {Map<Key,number|undefined>} */
 const stamps=new Map();
 /** @type {Map<Key,{sourceId:Key,previous:StageMark}>} */
 const blocked=new Map();
 /** @type {Advance[]} */
 const frames=[];
 /** @type {{id:Key, seen:boolean, time?:string} | null | undefined} */
 let recentStatus;
 /** @param {Key} id */
 const capture=id=>({value:results.get(id),stamp:stamps.get(id),seen:seen.has(id)});
 /** @param {Key} id @param {Key} value @param {number} [index] */
 const put=(id,value,index)=>{if(value===undefined){results.delete(id);stamps.delete(id);}else{results.set(id,value);stamps.set(id,index);}};
 /** @param {Key} id @param {StageMark} prior */
 const restore=(id,prior)=>{put(id,prior.value,prior.stamp);if(prior.seen)seen.add(id);else seen.delete(id);};
 for(const [index,e]of journeyEffectiveEvents(app).entries()){
  const m=e.metadata??{};
  if(e.type==='status'){const id=m.stage_id??m.to;recentStatus={id,seen:seen.has(id),time:e.occurred_at};if(stages.some(n=>n.id===id))seen.add(id);continue;}
  const status=recentStatus;recentStatus=null;
  if(e.type==='start'){seen.add(m.stage??'preparing');continue;}
  if(e.type==='stage_result'){put(m.stage_id??m.stage,m.result,index);continue;}
  if(e.type!=='journey'||m.outcome==='result_cancelled')continue;
  const id=m.stage_id,to=m.to_stage_id;
  if(m.outcome==='not_entered'){blocked.set(to,{sourceId:id,previous:capture(to)});put(to,'not_entered',index);continue;}
  if(m.outcome==='not_entered_cancelled'){const prior=blocked.get(to);if(prior?.sourceId===id){restore(to,/** @type {NonNullable<typeof prior>} */ (prior).previous);blocked.delete(to);}continue;}
  if(m.outcome==='reverted'){
   for(const [target,mark]of blocked)if(mark.sourceId===id){restore(target,mark.previous);blocked.delete(target);}
   const frameIndex=frames.findLastIndex(frame=>frame.from===to&&frame.to===id),frame=frames[frameIndex];
   if(frame){
    if(stamps.get(to)===frame.index)restore(to,frame.source);
    restore(id,frame.target);
    for(const [target,prior]of frame.skipped)if(stamps.get(target)===frame.index)restore(target,prior);
    frames.splice(frameIndex);
   }else{seen.delete(id);put(id,undefined);if(results.get(to)==='advanced')put(to,undefined);}
   continue;
  }
  if(m.outcome==='advanced'&&to){const target=capture(to);if(status?.id===to&&status.time===e.occurred_at)target.seen=status.seen;frames.push({from:id,to,index,source:capture(id),target,skipped:(m.skipped_stage_ids??[]).map(target=>[target,capture(target)])});}
  seen.add(id);
  if(m.outcome!=='identified'&&(m.outcome!=='advanced'||results.get(id)!=='failed'))put(id,m.outcome==='failed'?'failed':m.outcome==='accepted'?'passed':m.outcome==='declined'?'declined':'advanced',index);
  for(const skipped of m.skipped_stage_ids??[])if(!seen.has(skipped)&&!results.has(skipped))put(skipped,'skipped',index);
  if(to){seen.add(to);if(['skipped','not_entered'].includes(results.get(to)??''))put(to,undefined);blocked.delete(to);}
 }
 return stages.map(n=>{const result=results.get(n.id),isCurrent=n.id===current&&app?.status!=='closed';return{...n,key:n.id,current:isCurrent,notEnteredFrom:result==='not_entered'?blocked.get(n.id)?.sourceId:undefined,result:result??'unrecorded',state:result==='failed'?'failed':isCurrent?'current':result==='not_entered'?'not_entered':result==='skipped'?'skipped':result==='declined'?'declined':result==='passed'?'passed':seen.has(n.id)?'visited':'unrecorded'};});
}
/** @param {Application} app */
export function journeyResultToUndo(app){
 const current=journeyCurrent(app),stage=journeyFlow(app).find(n=>n.id===current);if(!stage)return null;
 const latest=journeyEffectiveEvents(app).findLast(e=>resultEvent(e)&&(e.metadata?.stage_id??e.metadata?.stage)===current);
 if(!latest?.id)return null;const result=latest.type==='stage_result'?latest.metadata.result:latest.metadata.outcome;
 if(result==='failed'&&stage.result==='failed'&&app.status!=='closed')return latest;
 if(app.status==='closed'&&stage.type==='offer'&&(result==='declined'&&stage.result==='declined'&&app.closed_reason==='offer_declined'||result==='accepted'&&stage.result==='passed'&&app.closed_reason==='offer_accepted'))return latest;
 return null;
}
/** @param {Source} app */
export function journeyStatus(app){
 const flow=journeyFlow(app),current=journeyCurrent(app),stage=flow.find(n=>n.id===current),blocked=flow.find(n=>n.state==='not_entered'&&n.notEnteredFrom===current);
 if(app?.status==='closed')return{label:/** @type {Record<string,string>} */ ({offer_declined:'未接受 Offer',offer_accepted:'已接受 Offer',withdrawn:'已主动结束',rejected:'已被拒绝',position_closed:'招聘已结束',no_response:'长期无反馈'})[app.closed_reason??'']??'已结束',state:app.closed_reason==='offer_declined'?'declined':app.closed_reason==='offer_accepted'?'passed':'closed',stageId:current};
 if(stage?.state==='failed')return{label:stage.label+'未通过'+(blocked?'，未进入'+blocked.label:''),state:'failed',stageId:current};
 if(blocked)return{label:'未进入'+blocked.label,state:'not_entered',stageId:current};
 if(stage?.result==='passed')return{label:stage.label+'已通过',state:'passed',stageId:current};
 return{label:stage?.label??/** @type {Record<string,string>} */ ({assessment:'笔试轮次待确认',interview:'面试轮次待确认'})[app?.status??'']??'关注',state:stage?'current':'unknown',stageId:current};
}
/** @param {Source} app */
export function journeyRecords(app){const events=app?.events??[];return events.filter(e=>e.type==='journey'||e.type==='stage_result'||e.type==='status'&&!events.some(j=>j.type==='journey'&&j.occurred_at===e.occurred_at&&(j.metadata.to_stage_id===(e.metadata?.stage_id??e.metadata?.to)||e.metadata?.to==='closed'&&['accepted','declined'].includes(j.metadata.outcome??'')))||e.type==='start'&&(e.metadata?.stage??'preparing')!=='following');}

// Compact progress summaries only. journeyRecords remains the complete audit history.
/** @param {(Application & {events:JourneyEvent[]}) | undefined | null} app */
export function journeyProgressRecords(app){
 const events=app?.events??[],indices=new Map(events.map((event,index)=>[event,index])),effective=new Set(journeyEffectiveEvents(app)),cancelledMarks=new Set(),marks=new Map();
 const boundary=events.findLastIndex(event=>event.type==='journey'&&event.metadata?.outcome==='reverted');
 for(const event of events){if(event.type!=='journey')continue;const m=event.metadata??{},key=JSON.stringify([m.stage_id,m.to_stage_id]);if(m.outcome==='not_entered')marks.set(key,event);else if(m.outcome==='not_entered_cancelled'){if(marks.has(key))cancelledMarks.add(marks.get(key));marks.delete(key);}}
 const pairedReceipts=new Set(app?applicationTimeline(app).filter(entry=>entry.transition).map(entry=>entry.event):[]);
 return journeyRecords(app).filter(event=>!pairedReceipts.has(event)&&/** @type {number} */ (indices.get(event))>boundary&&effective.has(event)&&!cancelledMarks.has(event)&&!(event.type==='journey'&&['reverted','result_cancelled','not_entered_cancelled'].includes(event.metadata?.outcome??'')));
}

/** @param {Source} app */
export function journeyBlocked(app){const current=journeyCurrent(app);return journeyFlow(app).find(n=>n.state==='not_entered'&&n.notEnteredFrom===current)??null;}

// Pair an advancement with its underlying status receipt. The status remains
// the single editable record so changing an application time still updates it.
/** @param {Application & {events:JourneyEvent[]}} app @returns {import('../../ui/src/journey-contract.ts').TimelineEntry<JourneyEvent>[]} */
export function applicationTimeline(app){
 const events=app.events;
 /** @type {Map<Key, string>} */
 const stages=new Map([...journeyPlan(app),...(app.archived_stages??[])].map(stage=>[stage.id,stage.type]));
 const timeline=[];
 for(let i=events.length-1;i>=0;i--){
  const event=events[i],status=events[i-1],meta=event.metadata;
  if(event.type==='journey'&&meta.outcome==='advanced'&&status?.type==='status'){
   const before=status.metadata;
   const createdGap=Date.parse(event.created_at??'')-Date.parse(status.created_at??'');
   const legacyPair=before.from===meta.stage_type&&before.to===stages.get(meta.to_stage_id)&&
    (!before.stage_id||before.stage_id===meta.to_stage_id)&&
    (event.occurred_at===status.occurred_at||(createdGap>=0&&createdGap<=1000));
   if(meta.status_event_id?meta.status_event_id===status.id:legacyPair){
    timeline.push({event:status,transition:event});--i;continue;
   }
  }
  timeline.push({event});
 }
 return timeline;
}
