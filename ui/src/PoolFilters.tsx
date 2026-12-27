import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

type Defaults = Readonly<Record<string,string>>;

interface FilterHost {
  current():URLSearchParams;
  defaults():Defaults;
  closeIcon(button:HTMLButtonElement,label:string):void;
  submit():void;
}

const quickChoices = [
  ['publishedWithin','7','近7天发布'],
  ['experience','entry','应届 / 无经验'],
  ['employmentType','fulltime','全职岗位'],
  ['employmentType','internship','实习岗位']
] as const;
const field = (name:string)=>document.getElementById('pool-'+name) as HTMLSelectElement;
const changed = (control:HTMLSelectElement)=>control.dispatchEvent(new Event('change',{bubbles:true}));

// Only the buttons belong to React. The same named controls stay in the
// native form, including the multi-selects populated by the host.
export function createQuickFilters(panel:HTMLElement,defaults:FilterHost['defaults']){
  const quickFilters=document.createElement('div');
  quickFilters.className='pool-quick-filters';
  const root=createRoot(quickFilters);
  function choose(name:string,value:string){
    const control=field(name);
    control.value=control.value===value?defaults()[name]??'':value;
    changed(control);
    syncQuickFilters();
  }
  let previous:readonly boolean[]|undefined;
  function draw(pressed:boolean){
    const next=pressed?quickChoices.map(([name,value])=>field(name).value===value):undefined;
    if(next&&previous&&next.every((item,i)=>item===previous?.[i]))return;
    previous=next;
    flushSync(()=>root.render(quickChoices.map(([name,value,label],index)=>
      <button key={name+value} type="button" className="small"
        aria-pressed={next?.[index]}
        onClick={()=>choose(name,value)}>{label}</button>
    )));
  }
  draw(false);
  const syncQuickFilters=()=>draw(true);
  panel.addEventListener('change',syncQuickFilters);
  return {quickFilters,syncQuickFilters};
}

export function centeredPoolOptions(host:FilterHost){
  const details=document.getElementById('pool-more-filters') as HTMLDetailsElement;
  const trigger=details.querySelector('summary')!;
  const panel=details.querySelector<HTMLElement>('.pool-advanced-panel')!;
  const button=(id:string)=>document.getElementById('pool-advanced-'+id) as HTMLButtonElement;
  function associate(){
    for(const input of panel.querySelectorAll('input,select,textarea'))input.setAttribute('form','pool-query');
  }
  associate();
  document.body.append(panel);
  const dialog=document.createElement('dialog');
  dialog.id='pool-options-dialog';
  dialog.className='opportunity-design-dialog pool-b-dialog';
  dialog.setAttribute('aria-labelledby','pool-options-heading');
  const cancel=()=>button('cancel').click();
  const root=createRoot(dialog);
  flushSync(()=>root.render(<>
    <header>
      <h2 id="pool-options-heading">更多筛选</h2>
      <button type="button" onClick={cancel} ref={node=>{if(node)host.closeIcon(node,'关闭更多筛选')}}/>
    </header>
    <div className="opportunity-dialog-body" ref={node=>{if(node)node.append(panel)}}/>
    <footer ref={node=>{
      const actions=panel.querySelector(':scope>.actions');
      if(node&&actions)node.append(...actions.children);
    }}/>
  </>));
  document.body.append(dialog);
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-controls',dialog.id);
  trigger.setAttribute('aria-expanded','false');

  let opener:HTMLElement|null=null;
  function notify(open:boolean){
    trigger.setAttribute('aria-expanded',String(open));
    panel.dispatchEvent(new ToggleEvent('toggle',{oldState:open?'closed':'open',newState:open?'open':'closed'}));
  }
  function show(){
    opener=document.activeElement as HTMLElement|null;
    if(!dialog.open)dialog.showModal();
    notify(true);
    dialog.querySelector<HTMLButtonElement>('header button')!.focus({preventScroll:true});
  }
  function hide(){
    if(dialog.open)dialog.close();
    else notify(false);
  }
  trigger.onclick=event=>{
    event.preventDefault();
    if(dialog.open)cancel();
    else show();
  };
  panel.addEventListener('toggle',event=>{details.open=(event as ToggleEvent).newState==='open'});
  dialog.addEventListener('cancel',event=>{event.preventDefault();cancel()});
  dialog.addEventListener('close',()=>{
    notify(false);
    if(opener?.isConnected)opener.focus({preventScroll:true});
  });

  // Capture the set after all dynamic select elements have been placed.
  function bind(sync:()=>void){
    const controls=Array.from(panel.querySelectorAll('select')).filter(e=>e.id!=='pool-pageSize');
    function restore(params:URLSearchParams|null){
      const defaults=host.defaults();
      for(const control of controls){
        if(control.multiple){
          const values=params?.getAll(control.name)??[];
          for(const option of control.options)option.selected=values.includes(option.value);
        }else control.value=params?.get(control.name)??defaults[control.name]??'';
        changed(control);
      }
    }
    function discard(){
      restore(host.current());
      details.open=false;
      hide();
      sync();
    }
    button('reset').onclick=()=>{restore(null);sync()};
    button('cancel').onclick=discard;
    button('apply').onclick=host.submit;
    details.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();discard();trigger.focus()}
    });
    document.addEventListener('click',event=>{
      const target=event.target as Node;
      if(details.open&&!details.contains(target)&&!panel.contains(target)&&!dialog.contains(target))discard();
    });
    return controls;
  }
  return {dialog,panel,trigger,hide,associate,bind};
}

const scopes=[['all','全部岗位'],['saved','已收藏'],['my_jobs','跟进中']] as const;
const displays=[['table','表格'],['cards','卡片']] as const;
type Scope=typeof scopes[number][0];
type Display=typeof displays[number][0];

interface ResultsHost {
  current():URLSearchParams;
  apply(next:URLSearchParams):void;
  show(view:Display):void;
}

// Selection reflects the query that was actually painted. Keep both button
// groups mounted when a second read starts or the narrow toolbar is collapsed.
export function createPoolResultControls(host:ResultsHost){
  const collections=document.createElement('nav');
  collections.className='pool-collections';
  collections.setAttribute('aria-label','收藏视图');
  const views=document.createElement('div');
  views.className='pool-view-tools';
  views.setAttribute('role','group');
  views.setAttribute('aria-label','视图');

  const scopeRoot=createRoot(collections);
  const displayRoot=createRoot(views);
  function select(value:Scope){
    const next=new URLSearchParams(host.current());
    if(value==='all')next.delete('userState');
    else next.set('userState',value);
    next.delete('page');
    host.apply(next);
  }
  function drawScopes(current?:Scope){
    flushSync(()=>scopeRoot.render(scopes.map(([value,label])=>
      <button key={value} type="button" className="secondary" data-collection={value}
        aria-pressed={current===undefined?undefined:current===value}
        onClick={()=>select(value)}>{label}</button>
    )));
  }
  function drawDisplays(current?:Display){
    flushSync(()=>displayRoot.render(<>
      <span>视图</span>
      {displays.map(([value,label])=>
        <button key={value} type="button" className="small"
          aria-pressed={current===undefined?undefined:current===value}
          onClick={()=>host.show(value)}>{label}</button>
      )}
    </>));
  }
  drawScopes();
  drawDisplays();
  let lastScope:Scope|undefined;
  let lastDisplay:Display|undefined;
  return {
    collections,views,
    updateScope(){
      const value=host.current().get('userState');
      const scope=value==='saved'||value==='my_jobs'?value:'all';
      if(lastScope!==scope)drawScopes(scope);
      lastScope=scope;
    },
    updateDisplay(view:Display){
      if(lastDisplay!==view)drawDisplays(view);
      lastDisplay=view;
    }
  };
}
