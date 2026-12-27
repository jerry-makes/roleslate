import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

export type ImportMode = 'link' | 'manual';
export interface ImportContext {
  task:{dialog:HTMLDialogElement;body:HTMLElement;show():void};
  importPanel:HTMLElement;
  manualPanel:HTMLElement;
  manualForm:HTMLFormElement;
  sourceEntry:HTMLElement;
  entryTabs:HTMLElement;
  footer:HTMLElement;
  manualSubmit:HTMLButtonElement;
  batchPanel:HTMLElement;
  sourcePreview:HTMLElement;
  sourceSave:HTMLFormElement;
  sourceExisting:HTMLButtonElement;
  fallback:HTMLElement;
  chooseMode(mode:ImportMode):void;
  createSections:typeof createImportSections;
}

const stages=['选择方式','读取与填写','确认保存'];
const methods=[
  {mode:'link',title:'读取公开链接',description:'单个岗位或包含多岗位的招聘页面',
    path:'M10 13a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.8 1.8M14 11a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.8-1.8'},
  {mode:'manual',title:'手动填写岗位',description:'',
    path:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6'}
] as const;
const facts=[['location','地点'],['salary','薪资'],['education','学历'],['experience','经验'],
  ['type','招聘类型'],['source-name','来源'],['url','招聘链接'],['published','发布时间']];
const descriptions=[['description','岗位原文'],['requirements','任职要求']];

function Review({form}:{form:HTMLFormElement}){
  const value=(key:string)=>form.querySelector<HTMLInputElement|HTMLTextAreaElement>('#opportunity-'+key)?.value;
  const fields=facts.filter(([key])=>value(key));
  return <>
    <h2>{value('title')}</h2>
    <p className="import-a-review-company">{value('company')}</p>
    <dl className="import-a-review-facts" hidden={!fields.length}>
      {fields.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{value(key)}</dd></div>)}
    </dl>
    {descriptions.map(([key,label])=>value(key)&&<section key={key}>
      <h3>{label}</h3><p className="import-a-original">{value(key)}</p>
    </section>)}
  </>;
}

// The original form stays mounted. Render a fresh review only on explicit advance.
export function createImportSections(steps:HTMLElement,choices:HTMLElement,review:HTMLElement,onChoose:(mode:ImportMode)=>void){
  const progress=createRoot(steps),picker=createRoot(choices),preview=createRoot(review);
  const buttons=new Map<ImportMode,HTMLButtonElement>();
  let lastStep:number|undefined,lastMode:ImportMode|undefined;
  let revision=0;
  return {
    paint(step:number,mode:ImportMode){
      if(lastStep===step&&lastMode===mode)return;
      flushSync(()=>{
        if(lastStep!==step)progress.render(stages.map((text,i)=>
          <span key={text} className={step===i+1?'current':''} aria-current={step===i+1?'step':undefined}>
            <b>{i+1}</b><span>{text}</span>
          </span>));
        if(lastMode!==mode)picker.render(methods.map(option=>
          <button type="button" className="import-a-choice" aria-pressed={option.mode===mode}
            ref={node=>{if(node)buttons.set(option.mode,node);else buttons.delete(option.mode);}}
            key={option.mode} onClick={()=>onChoose(option.mode)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={option.path}/></svg>
            <strong>{option.title}</strong>{option.description&&<small>{option.description}</small>}
          </button>));
      });
      lastStep=step;lastMode=mode;
    },
    focus(mode:ImportMode,options?:FocusOptions){buttons.get(mode)?.focus(options);},
    review(form:HTMLFormElement){flushSync(()=>preview.render(<Review key={++revision} form={form}/>));}
  };
}
