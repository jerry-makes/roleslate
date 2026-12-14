import {settingsButton,settingsEntry,revealSetting} from './settings-layout.mjs';
import {showResultToast} from './ui-surfaces.mjs';

export function renderWindowPlacement(body,api){
  if(!api?.placement||!api.savePlacement)return;
  const modes=[['system','系统默认'],['center','居中'],['top-left','左上角'],['top-right','右上角'],['bottom-left','左下角'],['bottom-right','右下角'],['last','上次关闭位置'],['custom','自定义']];
  const heading=document.createElement('h3');heading.className='appearance-group-title';heading.textContent='窗口启动位置';body.append(heading);
  const trigger=settingsEntry(body,'窗口启动位置','window',()=>revealSetting(trigger,list,trigger.getAttribute('aria-expanded')!=='true',true));trigger.classList.add('settings-position-trigger');trigger.querySelector('span').hidden=true;
  trigger.classList.add('appearance-disclosure');trigger.setAttribute('aria-expanded','false');
  const summary=document.createElement('span');summary.className='appearance-summary';trigger.lastChild.before(summary);
  const list=document.createElement('div');list.className='placement-options';list.id='placement-options';list.hidden=true;trigger.setAttribute('aria-controls',list.id);body.append(list);
  const form=document.createElement('form');form.className='placement-custom';form.id='placement-coordinates';form.hidden=true;
  function axis(name){const label=document.createElement('label');label.textContent=name;const input=document.createElement('input');input.type='number';input.min='-100000';input.max='100000';input.step='1';input.required=true;label.append(input);form.append(label);return input;}
  const x=axis('X'),y=axis('Y');
  const submit=settingsButton(form,'确定',null,true);submit.type='submit';
  let value,working=false;
  const choices=new Map();
  for(const [id,label] of modes){
    choices.set(id,settingsButton(list,label,()=>{
      if(id==='custom'){
        const open=choices.get(id).getAttribute('aria-expanded')!=='true';
        revealSetting(choices.get(id),form,open,true);
        (open?x:choices.get(id)).focus({preventScroll:true});return;
      }
      void save({mode:id});
    }));
  }
  const custom=choices.get('custom');custom.setAttribute('aria-controls',form.id);custom.setAttribute('aria-expanded','false');
  form.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();revealSetting(custom,form,false,true);custom.focus({preventScroll:true});}});
  list.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();revealSetting(trigger,list,false,true);trigger.focus({preventScroll:true});}});
  list.append(form);form.onsubmit=e=>{e.preventDefault();void save({mode:'custom',x:x.valueAsNumber,y:y.valueAsNumber});};
  function paint(){
    trigger.disabled=!value;
    if(!value)return;
    summary.textContent=modes.find(([id])=>id===value.mode)?.[1]||'系统默认';
    if(value.mode==='custom')summary.textContent+='（'+value.x+', '+value.y+'）';
    trigger.setAttribute('aria-label','窗口启动位置 '+summary.textContent);
    for(const [id,b] of choices){b.disabled=working;b.setAttribute('aria-pressed',String(id===value.mode));}
    submit.disabled=working;
  }
  async function save(next){
    if(working)return;working=true;paint();
    try{const saved=await api.savePlacement(next);if(saved?.mode!==next.mode)throw Error();value=saved;if(!form.hidden)revealSetting(custom,form,false,true);revealSetting(trigger,list,false,true);if(trigger.getClientRects().length)trigger.focus({preventScroll:true});}
    catch{showResultToast('窗口启动位置未保存，请重试。',{error:true});}
    finally{working=false;paint();}
  }
  const retry=settingsButton(body,'重新读取',read);retry.hidden=true;
  async function read(){retry.hidden=true;paint();try{const result=await api.placement();if(!modes.some(([id])=>id===result?.mode))throw Error();value=result;x.value=value.x??0;y.value=value.y??0;paint();}catch{retry.hidden=false;showResultToast('无法读取窗口启动位置。',{error:true});}}
  void read();
}
