import {createRoot} from 'react-dom/client';
import {createPortal,flushSync} from 'react-dom';
import {Fragment} from 'react';
import type {Snapshot} from './HomeOverview';

interface Dialog {
  dialog:HTMLDialogElement;
  title:HTMLHeadingElement;
  body:HTMLElement;
  footer:HTMLElement;
  close:HTMLButtonElement;
}
interface Actions {
  open:(key:string,source:HTMLButtonElement,step?:number)=>void;
  addSchedule:()=>void;
  mail:(id:string)=>Promise<{body?:string}>;
  valid:()=>boolean;
  compass:string;
}
type Kind='job'|'event'|'mail'|'resume'|'experience';
interface Entry {
  title?:string;
  text?:string;
  extra?:string;
  target?:string;
  kind?:Kind;
  messageBody?:boolean;
}
interface View {
  heading:string;
  entries:Entry[];
  link?:string;
  label?:string;
  message?:string;
  pager?:{events:NonNullable<Snapshot['events']>;index:number};
}
const localTime=(time:string)=>new Date(time).toLocaleString('zh-CN');

function materialEntries(data:Snapshot,key:string):View{
  const detail=key.startsWith('resume:')||key.startsWith('experience:');
  const entries:Entry[]=[];
  const view:View={heading:'我的材料',entries};
  if(!detail){
    if(key!=='experiences'){
      for(const item of data.resumes??[])entries.push({
        title:item.title||item.name,text:item.version+'（'+item.status+'）',kind:'resume',target:'resume:'+item.id
      });
    }
    if(key!=='resumes'){
      for(const item of data.experiences??[])entries.push({
        title:item.title||item.name,text:item.detail,kind:'experience',target:'experience:'+item.id
      });
    }
  }else if(key.startsWith('resume:')){
    for(const item of data.resumes??[]){
      if(item.id!==key.slice(7))continue;
      entries.push({title:item.name+' · '+item.version,text:item.status});
      if(item.updatedAt)entries.push({title:'更新时间',text:localTime(item.updatedAt)});
      view.link=item.href;
      view.label='打开简历';
    }
  }else{
    for(const item of data.experiences??[]){
      if(item.id!==key.slice(11))continue;
      entries.push({title:item.name,text:item.detail});
      for(const fact of item.facts??[])entries.push({title:'经历内容',text:fact.text});
      if(item.raw_text)entries.push({title:'原始内容',text:item.raw_text});
      view.link=item.href;
      view.label='管理经历';
    }
  }
  if(key==='materials'&&(data.resumes===null||data.experiences===null)){
    entries.push({title:'部分材料暂时无法读取',text:'请返回首页重新读取，已有内容仍保留。'});
  }
  view.link??=key==='resumes'?'/resume':'/profile';
  view.label??=key==='resumes'?'打开简历制作':'打开我的经历';
  return view;
}

function eventEntries(data:Snapshot,key:string):View{
  const events=data.events??[];
  if(key==='events'){
    return {heading:'近期日程',link:'/organizer',label:'打开日程',entries:events.map(item=>({
      title:item.title||item.name,text:item.date+' '+item.time+' · '+item.company,kind:'event',target:'event:'+item.id
    }))};
  }
  const entries:Entry[]=[];
  const index=events.findIndex(e=>e.id===key.slice(6));
  for(const event of events){
    if(event.id!==key.slice(6))continue;
    entries.push({title:event.title,text:[event.date+' '+event.time,event.company].filter(Boolean).join(' · ')});
    if(event.note)entries.push({title:'安排内容',text:event.note});
    if(event.dueAt)entries.push({title:'安排时间',text:event.dueAt.includes('T')?localTime(event.dueAt):event.dueAt+' 全天'});
  }
  return {heading:'日程详情',link:events[index]?.href,label:'查看或编辑日程',entries,
    pager:index>=0&&events.length>1?{events,index}:undefined};
}

function selection(data:Snapshot,key:string,filter:string):View|undefined{
  if(key.startsWith('job:')){
    const job=data.jobs?.find(j=>j.id===key.slice(4));
    if(!job)return;
    const entries:Entry[]=[
      {title:'岗位名称',text:job.title},
      {title:'公司与地点',text:(job.company||'公司未提供')+' · '+job.city},
      {title:'当前阶段',text:job.stage},
      {title:'当前进展',text:job.next}
    ];
    if(job.progressRecordedAt)entries.push({title:'记录时间',text:localTime(job.progressRecordedAt)});
    return {heading:'岗位详情',entries,link:job.href,label:'管理此岗位'};
  }
  if(key==='jobs'||key==='filtered-jobs'){
    const jobs=(data.jobs??[]).filter(item=>key==='jobs'||item.type===filter);
    return {heading:'我的跟进岗位',link:'/my-jobs',label:'打开我的岗位',entries:jobs.map(job=>({
      kind:'job',title:job.title||job.name,text:(job.company||'公司未提供')+' · '+job.city+' · '+job.stage,
      extra:job.next,target:'job:'+job.id
    }))};
  }
  if(key==='events'||key.startsWith('event:'))return eventEntries(data,key);
  if(key==='mail'){
    return {heading:'招聘邮件',link:'/mailbox',label:'打开招聘邮箱',entries:(data.mail??[]).map(item=>({
      kind:'mail',title:item.title||item.name,text:item.company,extra:item.summary,target:'message:'+item.id
    }))};
  }
  if(key.startsWith('message:')){
    const item=data.mail?.find(m=>m.id===key.slice(8));
    if(!item)return;
    return {heading:'招聘邮件',message:item.id,link:item.href??'/mailbox',label:'到邮箱处理',entries:[
      {title:item.company+'：'+item.title,text:item.summary,messageBody:true},
      {title:'处理状态',text:item.displayStatus}
    ]};
  }
  return materialEntries(data,key);
}

function EmptyDetail({name,mailConnected,path}:{name:string;mailConnected?:boolean|null;path:string}){
  const titles:Record<string,string>={
    events:'暂时没有日程',jobs:'还没有跟进岗位',mail:mailConnected?'没有待处理邮件':'邮箱尚未连接',
    materials:'还没有材料',resumes:'还没有简历',experiences:'还没有经历'
  };
  return <div className="empty compact-empty">
    <span className="empty-icon"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={path}/></svg></span>
    <h3>{titles[name]??'还没有内容'}</h3>
  </div>;
}

function DetailRow({entry,open,body}:{entry:Entry;open:Actions['open'];body?:string}){
  const {kind,title,text,target}=entry;
  const content=entry.messageBody&&body?body:kind?text:text||'未说明';
  return <div className="dialog-row" data-detail-item={kind}>
    <div className="grow">
      <h3>{title}</h3><p className={entry.messageBody?'home-mail-body':undefined}>{content}</p>
      {(kind==='job'||kind==='mail')&&<p>{entry.extra}</p>}
    </div>
    {target&&<button type="button" data-home-open={target} onClick={e=>open(target,e.currentTarget)}>查看</button>}
  </div>;
}

function EventPager({pager,trigger,open}:{
  pager:NonNullable<View['pager']>;trigger:HTMLButtonElement;open:Actions['open'];
}){
  const {events,index}=pager;
  function move(label:string,offset:number){
    const target=events[index+offset];
    return <button type="button" className="secondary" disabled={!target}
      onClick={()=>{if(target)open('event:'+target.id,trigger,offset);}}>{label}</button>;
  }
  return <div className="home-event-pager">
    {move('上一项',-1)}<span>{(index+1)+' / '+events.length}</span>{move('下一项',1)}
  </div>;
}

export function createHomeDetail(surface:Dialog,actions:Actions){
  const {dialog,body,footer,title,close}=surface;
  const root=createRoot(body);
  let request=0;
  function show(key:string,trigger:HTMLButtonElement,step:number,data:Snapshot,filter:string){
    const ticket=++request;
    const view=selection(data,key,filter);
    if(!view){
      flushSync(()=>root.render(null));
      return;
    }
    function render(content?:string,error=false){
      if(!view)return;
      flushSync(()=>root.render(<Fragment key={ticket}>
        {view.entries.length?view.entries.map((entry,i)=>
          <DetailRow key={i} entry={entry} open={actions.open} body={content}/>
        ):<EmptyDetail name={key} mailConnected={data.mailConnected} path={actions.compass}/>}
        {error&&<p className="status">完整邮件暂时无法读取，可到邮箱重试。</p>}
        {createPortal(<>
          {view.pager&&<EventPager pager={view.pager} trigger={trigger} open={actions.open}/>}
          {key==='events'&&<button type="button" onClick={()=>{dialog.close();actions.addSchedule();}}>添加日程</button>}
          {view.link&&<a className="home-action" href={view.link}>{view.label}</a>}
          <button type="button" onClick={()=>dialog.close()}>关闭</button>
        </>,footer)}
      </Fragment>));
    }
    title.textContent=view.heading;
    render();
    if(view.message!==undefined){
      void actions.mail(view.message).then(full=>{
        if(actions.valid()&&dialog.open&&request===ticket)render(full.body);
      }).catch(()=>{
        if(dialog.open&&request===ticket)render(undefined,true);
      });
    }
    if(!dialog.open)dialog.showModal();
    body.scrollTop=0;
    if(step&&view.pager){
      const [previous,next]=footer.querySelectorAll<HTMLButtonElement>('.home-event-pager button');
      ((step<0&&!previous.disabled)||next.disabled?previous:next).focus({preventScroll:true});
    }else close.focus({preventScroll:true});
  }
  return {show,dispose(){request++;root.unmount();}};
}
