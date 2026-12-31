interface SearchControls {
  input:HTMLInputElement;
  form:HTMLFormElement;
  submit:HTMLButtonElement;
  defaults:Readonly<Record<string,string>>;
  pageSize:(params:URLSearchParams)=>string;
  current:()=>URLSearchParams;
  pending:()=>URLSearchParams|null;
  staged:()=>readonly HTMLSelectElement[];
  applying:()=>boolean;
  edit:(raw:string)=>void;
  resetExternal:()=>void;
  armExternal:(params:URLSearchParams)=>void;
  apply:(params:URLSearchParams)=>void;
  dismiss:()=>void;
}

// Values edited inside the advanced dialog are staged until Apply.
// Hidden sources can have several values and must survive a typed search.
export function submittedQuery(
  params:URLSearchParams, fields:Iterable<[string,string]>, staged:ReadonlySet<string>,
  applying:boolean, defaults:SearchControls['defaults'], pageSize:SearchControls['pageSize']
){
  const next=new URLSearchParams();
  const group=params.get('riskGroup');
  if(group&&group!=='all')next.set('riskGroup',group);
  for(const key of ['poolMetric','matchScope']){
    const value=params.get(key);
    if(value!==null)next.set(key,value);
  }
  for(const [key,raw] of fields){
    if(!applying&&staged.has(key))continue;
    const trimmed=raw.trim();
    if(!trimmed)continue;
    if(key==='pageSize'?params.has(key)||raw!==pageSize(params):raw!==defaults[key]){
      next.append(key,trimmed);
    }
  }
  if(!applying){
    for(const [key,value] of params)if(staged.has(key))next.append(key,value);
  }
  for(const source of params.getAll('source')){
    if(!next.getAll('source').includes(source))next.append('source',source);
  }
  if(next.has('source')&&params.get('status')==='all'&&params.get('recruitmentStatus')==='all'){
    if(!next.has('status'))next.set('status','all');
    if(!next.has('recruitmentStatus'))next.set('recruitmentStatus','all');
  }
  return next;
}

// Keep the same input and form. An IME commit queues a local search only.
// Explicit submission arms exactly one external intent for that query object.
export function bindPoolSearch(controls:SearchControls){
  const {input,form,submit}=controls;
  let composing=false;
  let timer:number|undefined;
  const cancel=()=>window.clearTimeout(timer);
  function validTerm(){
    const valid=input.value.trim().length<=200;
    input.setCustomValidity(valid?'':'关键词最多 200 个字符，其他筛选条件已保留。');
    if(!valid){input.reportValidity();input.setCustomValidity('');}
    return valid;
  }
  form.onsubmit=event=>{
    event.preventDefault();
    if(composing||!validTerm())return;
    cancel();
    const fields=new FormData(form) as Iterable<[string,string]>;
    const staged=new Set(controls.staged().map(field=>field.name));
    const applying=controls.applying();
    const next=submittedQuery(controls.current(),fields,staged,applying,controls.defaults,controls.pageSize);
    if(!applying&&event.submitter===submit)controls.armExternal(next);
    controls.apply(next);
    controls.dismiss();
  };
  form.addEventListener('reset',()=>input.setCustomValidity(''));
  input.addEventListener('compositionstart',()=>{
    composing=true;
    controls.resetExternal();
    cancel();
  });
  input.addEventListener('compositionend',()=>{
    composing=false;
    input.dispatchEvent(new Event('input'));
  });
  input.oninput=event=>{
    controls.resetExternal();
    const raw=input.value;
    controls.edit(raw);
    cancel();
    if(composing||(event as InputEvent).isComposing||!validTerm())return;
    const value=raw.trim();
    timer=window.setTimeout(()=>{
      const next=new URLSearchParams(controls.pending()??controls.current());
      if(value)next.set('q',value);
      else next.delete('q');
      next.delete('page');
      controls.apply(next);
    },220);
  };
  input.onkeydown=event=>{
    if(event.key!=='Enter'||event.isComposing||composing)return;
    event.preventDefault();
    if(!event.repeat)form.requestSubmit(submit);
  };
  return cancel;
}
