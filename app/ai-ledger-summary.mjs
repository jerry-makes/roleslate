// @ts-check

/** @typedef {{time:string,totalTokens:number|null}} UsageReceipt */

function bucket(){
  return {calls:0,tokens:0,unknown:0};
}

/** @param {ReturnType<typeof bucket>} group @param {UsageReceipt} row */
function count(group,row){
  group.calls++;
  if(row.totalTokens!==null&&Number.isSafeInteger(row.totalTokens))group.tokens+=row.totalTokens;
  else group.unknown++;
}

/**
 * Calendar boundaries belong to the requesting client. Zero tokens and a missing
 * receipt are different values, including when all calls for a day are unknown.
 * @param {Iterable<UsageReceipt>} rows
 * @param {string} timeZone
 * @param {number} [now]
 */
export function ledgerSummary(rows,timeZone,now=Date.now()){
  const dates=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const today=dates.format(now);
  const yesterday=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10);
  const current=bucket(),previous=bucket(),total=bucket();
  let baseline=false;
  for(const row of rows){
    const day=dates.format(new Date(row.time));
    count(total,row);
    if(day===today)count(current,row);
    if(day===yesterday)count(previous,row);
    if(day<=yesterday)baseline=true;
  }
  return {today,yesterday,current,previous,total,baseline};
}
