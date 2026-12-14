// Progress and calendar refer to one todo record, rather than copying timestamps.
export const sameJob=(item,row)=>!!(item.jobOpportunityId&&item.jobOpportunityId===row.opportunity?.id||item.workspaceId&&item.workspaceId===row.workspace?.id);
export function stageTime(career,row,stageId){
 const links=career?.stageTimeLinks??[],link=links.find(l=>l.jobKey===row.key&&l.stageId===stageId);
 const candidates=(career?.todos??[]).filter(t=>sameJob(t,row)&&t.stageId===stageId&&t.timePurpose!=='deadline');
 const linked=candidates.find(t=>t.id===link?.todoId),todo=linked??(candidates.length===1?candidates[0]:null);
 return{value:todo?.dueAt??null,todoId:todo?.id??null,ambiguous:!todo&&candidates.length>1,candidates,link,
  version:JSON.stringify([link??null,candidates.map(t=>[t.id,t.revision,t.dueAt]).sort((a,b)=>a[0].localeCompare(b[0]))])};
}
export function localMinute(value){if(!value)return '';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';const pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());}
export function scheduleDueAt(day,time,original){
 if(!day||!time)return day||null;
 const minute=time.length===8&&time.endsWith(':00')?time.slice(0,5):time;
 if(original?.includes('T')&&localMinute(original)===day+'T'+minute)return original;
 return minuteISO(day,minute.slice(0,2),minute.slice(3));
}
export function minuteISO(day,hour,minute){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^([01]\d|2[0-3])$/.test(hour)||!/^([0-5]\d)$/.test(minute))throw Error('请选择完整日期、小时和分钟。');const value=day+'T'+hour+':'+minute,d=new Date(value);if(localMinute(d.toISOString())!==value)throw Error('此本地时间不存在，请重新选择。');return d.toISOString();}
