import {createRef} from 'react';
import {mountView} from './mount-rows';
import type {LinkedResume} from './resume-job-contract';

type Version = {id:string;name:string;createdAt:string};
type Workspace = {id:string;title:string;variant?:unknown;jdHash?:string;updated_at?:string};
type Link = {workspaceId:string;resumeId:string;jdHash?:string};
interface Career {
  resumes:Version[];
  resumeLinks:Link[];
}
type Choice = {value:string;label:string};
type LinkInput = {operation:'link_resume';jobKey:string;confirmed:true} &
  ({resumeId:string}|{sourceWorkspaceId:string});
type Revision = {
  expectedResumeId:string|null;
  expectedWorkspaceUpdatedAt:string|null;
  mutationId:string;
};
interface AutoSave {
  host:HTMLFormElement;
  read():string;
  write(value:string,id:string):Promise<unknown>;
  accept():void;
}
type LinkForm=HTMLFormElement & {
  saveChanges?:()=>Promise<boolean>;
  automatic?:{flush():Promise<boolean>};
};

interface Binding {
  integrated:boolean;
  job:{key:string;workspace?:Workspace|null};
  workspaces:Workspace[];
  career():Career;
  active?:LinkedResume;
  available:LinkedResume[];
  current?:Version;
  saved?:Link;
  display(time?:string|null):string;
  syncFooter():void;
  action(work:()=>Promise<void>):Promise<boolean>;
  bind(item:LinkedResume):Promise<unknown>;
  associate(input:LinkInput):Promise<unknown>;
  autoWork(id:string,request:()=>{body:LinkInput & Revision}):Promise<unknown>;
  automatic?:(options:AutoSave)=>{flush():Promise<boolean>};
  accepted(item:Version|undefined,form:HTMLFormElement):void;
}

function versionInput(jobKey:string,value:string):LinkInput {
  const [kind,id]=value.split(':');
  return {operation:'link_resume',jobKey,
    ...(kind==='current'?{sourceWorkspaceId:id}:{resumeId:id}),confirmed:true};
}

function menu({career,workspaces,available,display}:Binding):Choice[] {
  const versions=career().resumes.map(row=>({value:'saved:'+row.id,label:row.name+' · '+display(row.createdAt)}));
  const snapshots=workspaces.filter(row=>row.variant).map(row=>({
    value:'current:'+row.id,label:row.title+'的当前简历（关联时保留快照）'
  }));
  const items=[...versions,...snapshots];
  if(!available.length)return items;
  const independent=available.map(row=>({value:'independent:'+row.id,label:row.name+' · '+display(row.savedAt)}));
  return [{value:'',label:'选择已有简历'},...independent,...items];
}

// The independent library requires explicit confirmation. Only the legacy
// inline selector participates in the existing page-wide autosave queue.
export function mountJobResumePicker(host:HTMLElement,ports:Binding) {
  const {available,active,current,saved,integrated,job}=ports;
  const options=menu(ports);
  const library=available.length>0;
  const byId=new Map(available.map(item=>[item.id,item]));
  const control=createRef<HTMLSelectElement>(),button=createRef<HTMLButtonElement>();
  mountView(host,<>
    <h3>{integrated?'关联简历':'选择已有简历 / 历史版本'}</h3>
    {options.length?
    <form className="resume-link-form">
      <label>{integrated?'':'已有简历'}<select ref={control} aria-label="已有简历">
        {options.map(({value,label},index)=><option key={index} value={value}>{label}</option>)}
      </select></label>
      <button ref={button} type="submit">{library?'关联所选简历':'关联此简历'}</button>
    </form>:<p className="hint">还没有可关联的已保存简历。</p>}</>);
  if(!options.length)return;

  // The native selector is enhanced by the shared picker. Assign its value
  // before it is measured. Keep the save hook used by the drawer footer.
  const select=control.current!,apply=button.current!;
  const form=select.form as LinkForm;
  const initial=library&&active?'independent:'+active.id:current?'saved:'+current.id:options[0].value;
  select.value=initial;
  apply.hidden=true;
  const update=()=>{
    if(library){
      apply.disabled=!select.value||select.value===initial;
      apply.hidden=apply.disabled;
    } else {
      apply.disabled=!!current&&saved!.jdHash===job.workspace?.jdHash&&select.value==='saved:'+current.id;
      apply.textContent=apply.disabled?'已关联':'关联此简历';
    }
    ports.syncFooter();
  };
  select.onchange=update;
  update();

  form.saveChanges=async()=>{
    if(apply.disabled)return true;
    return ports.action(async()=>{
      const [kind,id]=select.value.split(':');
      if(library&&kind==='independent'){
        const item=byId.get(id);
        if(!item)throw Error('resume_not_found');
        await ports.bind(item);
      }else await ports.associate(versionInput(job.key,select.value));
    });
  };
  form.onsubmit=event=>{event.preventDefault();void form.saveChanges!();};
  if(library||!ports.automatic)return;

  const bound=()=>ports.career().resumeLinks.find(link=>link.workspaceId===job.workspace?.id);
  const automatic=ports.automatic({
    host:form,
    read:()=>select.value,
    write:(value,id)=>ports.autoWork(id,()=>{
      const {confirmed,...target}=versionInput(job.key,value);
      return {body:{
        ...target,expectedResumeId:bound()?.resumeId??null,
        expectedWorkspaceUpdatedAt:job.workspace?.updated_at??null,confirmed,mutationId:id
      }};
    }),
    accept:()=>{
      const linked=bound();
      ports.accepted(ports.career().resumes.find(item=>item.id===linked?.resumeId),form);
    }
  });
  form.automatic=automatic;
  form.onsubmit=event=>{event.preventDefault();void automatic.flush();};
}
