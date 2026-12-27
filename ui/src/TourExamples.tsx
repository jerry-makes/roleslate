import {flushSync} from 'react-dom';
import {useState,type ReactNode} from 'react';
import {mountView} from './mount-rows';

type Example = [title:string,action:string,body:string,change?:string,changed?:string];
type ResumeState = {role:string;reference:boolean;saved:boolean};
type Host = {footer:HTMLElement};
type Refresh = ()=>void;

function renderExample(popover:Host,children:ReactNode){
  const panel=document.createElement('section');
  panel.className='workbench-tour-example';
  panel.setAttribute('aria-label','示例');
  const unmount=mountView(panel,<><strong>示例</strong>{children}</>);
  popover.footer.before(panel);
  return ()=>{panel.remove();unmount()};
}

function ExampleToggle({label,confirmed}:{label:string;confirmed:string}){
  const [pressed,setPressed]=useState(false);
  return <button type="button" aria-pressed={pressed}
    onClick={()=>flushSync(()=>setPressed(value=>!value))}>{pressed?confirmed:label}</button>;
}

function InventoryExample({example,refresh,signal}:{example:Example;refresh:Refresh;signal:AbortSignal}){
  const [title,action,body,change,changed]=example;
  return <>
    <span>{title}</span>
    <details ref={element=>{element?.addEventListener('toggle',refresh,{signal})}}>
      <summary>{action}</summary>
      <p>{body}</p>
      {change&&<ExampleToggle label={change} confirmed={changed??''}/>}
    </details>
  </>;
}

export function watchTourExample(popover:Host,signal:AbortSignal,refresh:Refresh,example:Example,eligible:()=>boolean){
  let dispose:(()=>void)|undefined;
  const render=()=>{
    if(!eligible()){
      if(dispose){dispose();dispose=undefined;refresh()}
      return;
    }
    if(dispose)return;
    dispose=renderExample(popover,<InventoryExample example={example} refresh={refresh} signal={signal}/>);
    refresh();
  };
  document.addEventListener('tour-inventory-changed',render,{signal});
  document.addEventListener('input',render,{signal});
  signal.addEventListener('abort',()=>dispose?.(),{once:true});
  render();
}

// Use the guide's own draft and native input events. Real editor controls
// and their form state stay independent from the example.
function ResumeExample({lesson,state}:{lesson:string;state:ResumeState}){
  switch(lesson){
    case 'role':
      return <label>期望岗位<input ref={element=>{
        if(!element)return;
        element.value=state.role;
        element.oninput=()=>{state.role=element.value;state.saved=false};
      }}/></label>;
    case 'reference':
      return <label><input type="checkbox" ref={element=>{
        if(!element)return;
        element.checked=state.reference;
        element.onchange=()=>{state.reference=element.checked;state.saved=false};
      }}/>引用：校园活动复盘</label>;
    case 'preview':
      return <><span>{state.role||'简历'}</span><p>教育经历　信息管理专业</p>
        {state.reference&&<p>项目经历　校园活动复盘</p>}</>;
    case 'save':
      return <SaveExample state={state}/>;
    default:
      return <details><summary>导出预览</summary><p>{state.role||'简历'}</p></details>;
  }
}

function SaveExample({state}:{state:ResumeState}){
  const [saved,setSaved]=useState(state.saved);
  const save=()=>{
    state.saved=true;
    flushSync(()=>setSaved(true));
  };
  return <button type="button" onClick={save}>{saved?'已保存示例':'保存示例'}</button>;
}

export function showResumeExample(lesson:string,state:ResumeState,popover:Host){
  if(lesson)return renderExample(popover,<ResumeExample lesson={lesson} state={state}/>);
}
