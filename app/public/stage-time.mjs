// @ts-check
/**
 * @typedef {{jobOpportunityId?:string | null, workspaceId?:string | null}} Attachment
 * @typedef {Attachment & {id:string,stageId?:string,revision:number,dueAt?:string | null,timePurpose?:string}} Todo
 * @typedef {{key:string,opportunity?:{id:string} | null,workspace?:{id:string} | null}} Job
 * @typedef {{jobKey:string,stageId:string,todoId:string,lastReceivedAt?:string,lastSource?:string,lastMailId?:string}} Binding
 * @typedef {{stageTimeLinks?:Binding[],todos?:Todo[]}} Schedule
 */
// Progress and calendar refer to one todo record, rather than copying timestamps.
/** @param {Attachment} item @param {Job} row */
export const sameJob=(item,row)=>!!(item.jobOpportunityId&&item.jobOpportunityId===row.opportunity?.id||item.workspaceId&&item.workspaceId===row.workspace?.id);
/** @param {Schedule | undefined | null} career @param {Job} row @param {string} stageId */
export function stageTime(career,row,stageId){
 const links=career?.stageTimeLinks??[],link=links.find(l=>l.jobKey===row.key&&l.stageId===stageId);
 const candidates=(career?.todos??[]).filter(t=>sameJob(t,row)&&t.stageId===stageId&&t.timePurpose!=='deadline');
 const linked=candidates.find(t=>t.id===link?.todoId),todo=linked??(candidates.length===1?candidates[0]:null);
 return{value:todo?.dueAt??null,todoId:todo?.id??null,ambiguous:!todo&&candidates.length>1,candidates,link,
  version:JSON.stringify([link??null,candidates.map(t=>/** @type {[string,number,string|null|undefined]} */ ([t.id,t.revision,t.dueAt])).sort((a,b)=>a[0].localeCompare(b[0]))])};
}
/** @param {string | null | undefined} value */
export function localMinute(value){if(!value)return '';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';const pad=/** @param {number} n */ n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());}
/** @param {string} day @param {string} time @param {string | null} [original] */
export function scheduleDueAt(day,time,original){
 if(!day||!time)return day||null;
 const minute=time.length===8&&time.endsWith(':00')?time.slice(0,5):time;
 if(original?.includes('T')&&localMinute(original)===day+'T'+minute)return original;
 return minuteISO(day,minute.slice(0,2),minute.slice(3));
}
/** @param {string} day @param {string} hour @param {string} minute */
export function minuteISO(day,hour,minute){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^([01]\d|2[0-3])$/.test(hour)||!/^([0-5]\d)$/.test(minute))throw Error('请选择完整日期、小时和分钟。');const value=day+'T'+hour+':'+minute,d=new Date(value);if(localMinute(d.toISOString())!==value)throw Error('此本地时间不存在，请重新选择。');return d.toISOString();}

// A date-only schedule is already in local calendar coordinates. Timed events
// use the same local day in the dashboard, calendar and progress timeline.
/** @param {string | Date | null | undefined} value */
export function dayKey(value){
  if(!value)return '';
  if(/^\d{4}-\d{2}-\d{2}$/.test(/** @type {string} */(value)))return /** @type {string} */(value);
  const d=new Date(value);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
