import type {LessonStep} from './RoadmapDemo';
import type {ReactNode} from 'react';
import {useState} from 'react';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';

type Action=()=>void;
type ButtonProps={style?:string; action:Action; title?:string; children:ReactNode};
type Controls={
  chapter:string; index:number; step:LessonStep; missing:boolean; hasBack:boolean;
  branchLabel?:string; hidden:boolean; last:boolean; main:boolean;
  finish:Action; back:Action; branch:Action; next:Action; retry:Action; toggle:Action
};

const cardThemeKey='acceptance-roadmap-card-theme-v1';
const roots=new WeakMap<HTMLElement,Action>();
function cardHost(kind:string) {
  const card=document.createElement('section');
  card.className='roadmap-panel '+kind;
  card.dataset.cardTheme=localStorage.getItem(cardThemeKey)==='light'?'light':'dark';
  card.setAttribute('role','dialog');
  return card;
}

export function removeRoadmapCard(card?:HTMLElement|null) {
  if(!card)return;
  card.remove();
  roots.get(card)?.();
  roots.delete(card);
}

function Button({style,action,title,children}:ButtonProps){
  return <button type="button" className={'driver-popover-footer-btn '+(style??'')}
    title={title} aria-label={title} ref={el=>{if(el)el.onclick=action;}}>{children}</button>;
}

function Heading({welcome,label,description}:{welcome?:boolean;label:string;description:string}){
  return <>
    <h2 className="driver-popover-title" id={welcome?'roadmap-welcome-title':undefined}>{label}</h2>
    <p className="driver-popover-description" id={welcome?'roadmap-welcome-intro':undefined}>{description}</p>
  </>;
}

export function roadmapWelcome(skip:Action,begin:Action) {
  const card=cardHost('roadmap-welcome');
  card.setAttribute('aria-modal','true');
  card.setAttribute('aria-labelledby','roadmap-welcome-title');
  card.setAttribute('aria-describedby','roadmap-welcome-intro');
  roots.set(card,mountView(card,<>
    <Heading welcome label="欢迎使用 RoleSlate 求职工作台"
      description="从一段经历到一次投递，跟着路线图走一遍。点节点可以跳转，演示不会改动你的资料。"/>
    <footer className="driver-popover-footer">
      <Button action={skip}>跳过教程</Button>
      <Button style="roadmap-next" action={begin}>开始教程</Button>
    </footer>
  </>));
  const start=card.querySelector<HTMLButtonElement>('.roadmap-next')!;
  const dismiss=card.querySelector<HTMLButtonElement>('footer button')!;
  card.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();skip();}
    if(event.key==='Tab'){event.preventDefault();(document.activeElement===start?dismiss:start).focus();}
  });
  return {card,start};
}

function CardTheme({card}:{card:HTMLElement}){
  const [dark,setDark]=useState(card.dataset.cardTheme==='dark');
  const toggle=()=>{
    const next=card.dataset.cardTheme==='dark'?'light':'dark';
    card.dataset.cardTheme=next;
    localStorage.setItem(cardThemeKey,next);
    flushSync(()=>setDark(next==='dark'));
  };
  return <Button style="roadmap-theme-toggle" title={'切换为'+(dark?'浅色':'深色')+'讲解卡'} action={toggle}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {dark ? <>
        <circle cx="12" cy="12" r="4"/>
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>
      </> : <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/>}
    </svg>
  </Button>;
}

function LessonContent({card,actions:a}:{card:HTMLElement;actions:Controls}){
  const {step,missing}=a;
  const advance=!a.last?'下一步':!a.main?'返回主线':step.final?'结束教程':'下一章';
  return <>
    <CardTheme card={card}/>
    <Button style="driver-popover-close-btn" title={a.chapter==='profile'?'退出演示':'退出教程'} action={a.finish}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
      </svg>
    </Button>
    <Heading label={missing?'区域暂不可用':step.label}
      description={missing?'此板块还没有加载完成。可以继续下一步，或返回再看。':step.description}/>
    <footer className="driver-popover-footer">
      <Button action={a.hasBack?a.back:a.finish}>{a.hasBack?'上一步':'跳过教程'}</Button>
      {step.retryPool&&<Button style="roadmap-retry" action={a.retry}>重新读取</Button>}
      {a.branchLabel&&<Button style="roadmap-branch" action={a.branch}>{'前往'+a.branchLabel}</Button>}
      <Button style="roadmap-map-toggle" action={a.toggle}>{a.hidden?'显示路线图':'隐藏路线图'}</Button>
      <Button style="roadmap-next" action={a.next}>{advance}</Button>
    </footer>
  </>;
}

export function roadmapLesson(actions:Controls) {
  const card=cardHost('roadmap-candidate');
  card.lang='zh-CN';
  card.setAttribute('aria-label',actions.step.label);
  roots.set(card,mountView(card,<LessonContent card={card} actions={actions}/>));
  card.dataset.chapter=actions.chapter;
  card.dataset.step=String(actions.index);
  card.dataset.target=actions.missing?'unavailable':actions.step.target;
  return card;
}
