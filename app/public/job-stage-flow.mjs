// @ts-check
/** @import {Application} from '../../ui/src/journey-contract.ts' */
export const jobStages=[['following','关注'],['preparing','准备投递'],['applied','已投递'],['assessment','笔试'],['interview','面试'],['offer','Offer']];
/** @param {Application|null|undefined} application @param {string} stage */
export function stageOccurrence(application,stage){
 const events=application?.events??[],start=events.find(e=>e.type==='start');
 return events.findLast(e=>e.type==='stage_result'&&e.metadata?.stage===stage)?.occurred_at??events.findLast(e=>e.type==='status'&&e.metadata?.to===stage)?.occurred_at??(stage==='applied'?application?.applied_at:null)??(stage==='closed'?application?.closed_at:null)??(stage===(start?.metadata?.stage??'preparing')?start?.occurred_at??application?.started_at:null)??null;
}
/** @param {Application|null|undefined} application */
export function stageFlow(application){
 const events=application?.events??[],visited=/** @type {Set<string|undefined>} */(new Set(['following']));
 for(const event of events){if(event.type==='start')visited.add(event.metadata?.stage??'preparing');if(event.type==='status')visited.add(event.metadata?.to);}
 const current=application?.status??'following';
 return jobStages.map(([key,label])=>{const result=events.findLast(e=>e.type==='stage_result'&&e.metadata?.stage===key)?.metadata.result;return{key,label,result:result??'unrecorded',state:result==='failed'?'failed':result==='passed'?'passed':key===current?'current':visited.has(key)?'visited':'unrecorded',current:key===current};});
}
