import {careerPanelSymbol} from './time-route-view.mjs';
import {showJobPanelRead} from './job-panel-read.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {emptyState} from './ui-surfaces.mjs';

const node=(p,t,text,cls)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;p.append(n);return n;};
const action=(p,text,press)=>{const b=node(p,'button',text,'secondary');b.type='button';b.onclick=press;return b;};
const format=value=>value?new Date(value).toLocaleString('zh-CN'):'接收时间未提供';

function mailRow(list,mail,load,isCurrent){
  const subject=mail.subject||'无主题邮件',row=node(list,'article',undefined,'journey-mail-item');
  const info=node(row,'div',undefined,'journey-mail-info');
  node(info,'h4',subject);
  const meta=node(info,'div',undefined,'journey-mail-meta');
  node(meta,'span',mail.sender||'发件人未提供');
  const time=node(meta,'time',format(mail.receivedAt));if(mail.receivedAt)time.dateTime=mail.receivedAt;
  const body=node(row,'div',undefined,'journey-mail-content');
  body.id='journey-mail-'+crypto.randomUUID();body.hidden=true;
  let opened=false,loading=false,pending=false;
  const label=(word,expanded=false)=>{
    read.textContent=word;
    read.setAttribute('aria-label',word+'：'+subject);
    read.setAttribute('aria-expanded',String(expanded));
  };
  const read=action(row,'查看邮件',async()=>{
    if(loading)return;
    if(opened){body.hidden=!body.hidden;label(body.hidden?'查看邮件':'收起邮件',!body.hidden);return;}
    loading=true;read.disabled=true;
    if(pending){body.hidden=true;body.replaceChildren();pending=false;read.setAttribute('aria-expanded','false');}
    showReadPlaceholder(read,'正在读取邮件正文');
    try{
      const {mail:{selected}}=await load(mail.id);
      if(!row.isConnected||!isCurrent())return;
      if(!selected||selected.id!==mail.id)throw Error('linked_mail_unavailable');
      node(body,'pre',selected.body,'journey-mail-body');opened=true;body.hidden=false;label('收起邮件',true);
    }catch{
      if(!row.isConnected||!isCurrent())return;
      const notice=node(body,'p','邮件暂时无法读取，请重试。','status');notice.role='status';
      pending=true;body.hidden=false;label('重试查看',true);
    }finally{loading=false;if(read.isConnected)read.disabled=false;}
  });
  label('查看邮件');
  read.setAttribute('aria-controls',body.id);row.insertBefore(read,body);
}

export async function renderJobMailPanel(panel,{load,isCurrent}){
  panel.classList.add('journey-resource-panel','managed-mail-panel');panel.replaceChildren();
  const loading=node(panel,'p','','status');loading.role='status';const ready=showJobPanelRead(loading,'正在读取关联邮件…');
  try{
    const {mail}=await load();if(!isCurrent())return;
    if(!Array.isArray(mail?.messages))throw Error('linked_mail_list_unavailable');
    ready();panel.replaceChildren();
    const head=node(panel,'header',undefined,'managed-mail-heading');
    node(head,'h3','当前岗位的关联邮件','career-panel-identity').prepend(careerPanelSymbol('/mailbox'));
    const inbox=node(head,'a','打开招聘邮箱','ui-action-link secondary');inbox.href='/mailbox';
    const connection=mail.connection==='ready'?'':mail.connection==='not_connected'?'邮箱未连接；这里仅显示已有缓存。':'邮箱连接需要检查；这里仅显示已有缓存。';
    if(!mail.messages.length){
      emptyState(panel,{title:'尚无已关联邮件',description:connection,icon:'mail',heading:'h3'}).classList.add('journey-resource-empty');
      return;
    }
    if(connection)node(panel,'p',connection,'hint journey-mail-connection');
    const list=node(panel,'div',undefined,'journey-resource-content journey-mail-list');
    for(const item of mail.messages)mailRow(list,item,load,isCurrent);
  }catch{
    if(!isCurrent())return;
    ready();loading.textContent='关联邮件暂时无法读取。';loading.role='alert';
    action(panel,'重新读取',()=>void renderJobMailPanel(panel,{load,isCurrent}));
  }
}
