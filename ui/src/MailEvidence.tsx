import {Fragment} from 'react';
import {createPortal} from 'react-dom';
import type {MailTime} from '../../app/mail-suggestions.mjs';
import type {localMinute} from '../../app/public/stage-time.mjs';

interface Invitation {
  event?: {kind:string; reason?:string} | null;
  body?:string;
  timeElapsed?:boolean;
  timeEvidence?:Partial<MailTime> | null;
  truncated?:boolean;
  recruitmentRelated?:boolean;
  evidence?:string;
  candidates?:{company:string; title:string; confidence:string; evidence:string[]}[];
}

export interface ReaderEvidence {
  header:HTMLElement;
  details:HTMLDetailsElement;
  mail:Invitation;
  current():boolean;
  localMinute:typeof localMinute;
}

type Lookup = (text:unknown)=>(()=>void)|null;

// Only explicit facts from this message. Quoted history, uncertain local time
// and ambiguous venues do not become facts or schedule defaults.
function invitationFacts(m:Invitation, localMinute:ReaderEvidence['localMinute']) {
  if(!['interview','written_test','assessment'].includes(m.event?.kind!)||m.timeElapsed)return [];
  const facts:string[]=[], time=m.timeEvidence;
  if(time?.time&&!time.zoneNeedsConfirmation&&['start','deadline'].includes(time.purpose!)&&Number.isFinite(time.offsetMinutes)){
   const instant=Date.parse(time.date+'T'+time.time+':00Z')-time.offsetMinutes!*60000;
   if(Number.isFinite(instant))facts.push((time.purpose==='deadline'?'截止':'开始')+' · '+localMinute(new Date(instant).toISOString()).replace('T',' '));
  }
  if(m.body&&!m.truncated){
   const lines=m.body.split(/\r?\n/);
   const boundary=lines.findIndex(s=>/^\s*(?:>|-{2,}|On .*wrote:|在.*写道[：:]|发件人[：:]|From:)/i.test(s));
   const fields=lines.slice(0,boundary<0?lines.length:boundary).map(s=>s.trim())
    .filter(s=>/^(?:面试|笔试|测评)?(?:方式|地点|平台|渠道)[：:]\s*[^\s].{0,39}$/.test(s)&&!/(?:https?:|待定|另行通知|未确定)/i.test(s));
   for(const keys of [/地点[：:]/,/(?:方式|平台|渠道)[：:]/]){
    const matching=fields.filter(line=>keys.test(line));
    if(matching.length===1)facts.push(matching[0]);
   }
  }
  return facts;
}

function Facts({view}:{view:ReaderEvidence}) {
  const event=view.mail.event;
  const facts=invitationFacts(view.mail,view.localMinute);
  return <>
    {!!event?.reason && <p className="mail-helper">{event.reason}</p>}
    {(event?.kind==='cancel'||event?.kind==='change') &&
      <p className="mail-helper">请核对原文，已有日程不会自动变更。</p>}
    {facts.length>0 && <div className="mail-reader-facts">
      {facts.map((fact,i)=><span key={i}>{fact}</span>)}
    </div>}
  </>;
}

export function MailEvidence({view,lookup}:{view:ReaderEvidence;lookup:Lookup}) {
  const m=view.mail;
  function quote(text:string) {
    const reveal=lookup(text);
    if(!reveal)return text??'';
    return <button className="workbench-text-link mail-evidence-quote" type="button"
      data-link-kind="internal" onClick={()=>{if(view.current())reveal();}}>{text}</button>;
  }
  return <>
    {createPortal(<Facts view={view}/>,view.header)}
    {createPortal(<>
      <summary>识别依据</summary>
      <p>{m.recruitmentRelated&&m.evidence ? quote(m.evidence)
        : m.recruitmentRelated?'通知类型仍需核实。':'未识别到招聘相关内容。'}</p>
      {m.candidates?.map((c,i)=><p key={i}>
        {c.company+' · '+c.title+'：'}
        {c.evidence.map((text,j)=><Fragment key={j}>{j>0&&'；'}{quote(text)}</Fragment>)}
        {'（'+(c.confidence==='suggested'?'建议核对关联':'尚不足以确定')+'）'}
      </p>)}
    </>,view.details)}
  </>;
}
