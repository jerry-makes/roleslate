import type {Account, Pool, SavedModel} from './ConnectionDirectory';
import type {Catalog} from './catalog-contract';
import {catalogFailure} from './ServiceDetail';

type Rules = typeof import('../../app/public/ai-model-options.mjs');
type Strategy = Pick<Rules,'modelSupport'|'effortLabel'|'effectiveEffort'|'pickerSuggestions'|'allowedModelChoice'|'workbenchModel'>;
type Source = Parameters<Rules['pickerSuggestions']>[0];
type ResponseData = Catalog & {previewId?:string;connectionId?:string;version?:number};
type Read = Source & {action:'previewCatalog';draftId?:string;apiKey:string;force:boolean};
type Controls = Pick<ReturnType<typeof import('./ConnectionFields').mountCurrentModel>,'modelRow'|'model'|'manual'|'effort'>;
type Picker = {
  readSource():Source;
  canRequest():boolean;
  placeholder:string;
  update(id:string, model:SavedModel|undefined, effort:string):void;
} & ({saved:Account;secret?:never;info?:never} | {saved?:never;secret:HTMLInputElement;info:HTMLElement});
interface Context extends Pick<Pool,'all'|'owns'|'uniqueName'|'providerGuides'>,Strategy {
  form:HTMLFormElement;
  current?:SavedModel;
  choosing:boolean;
  state():Pool['data'] & {encryptionAvailable?:boolean};
  busy():boolean;
  showingGuide():boolean;
  owner():Account;
  choose(owner:Account):void;
  request(input:Read):Promise<ResponseData>;
  populate:ReturnType<typeof import('../../app/public/ai-model-pool.mjs').modelPool>['populate'];
  modelTitle:typeof import('../../app/public/ai-model-pool.mjs').modelTitle;
}

// Keep native controls alive while their options change. The list and a new
// connection dialog each need their own draft identity and async generation.
export function connectionPickers(context:Context){
  const {all,current,form,owns,choosing,uniqueName,providerGuides,populate,modelTitle,
    modelSupport,effortLabel,effectiveEffort,pickerSuggestions,allowedModelChoice,workbenchModel}=context;
  function effortOptions(control:HTMLSelectElement,model:Source & {modelId:string},preferred='default'){
    const support:Pick<ReturnType<Rules['modelSupport']>,'reason'|'efforts'|'toggleOnly'>=model?.modelId?modelSupport(model):{efforts:['default']};
    const next=model?effectiveEffort(model,preferred):'default';
    control.replaceChildren(...support.efforts.map(v=>new Option(effortLabel(v),v)));
    control.value=support.efforts.includes(next)?next:'default';
    control.disabled=support.efforts.length<2;
    const label=support.toggleOnly?'思考模式':'推理强度';
    control.closest('.ai-config-field')!.querySelector(':scope > span:first-child')!.textContent=label;
    control.setAttribute('aria-label',label);
    control.title=support.reason??'';
  }
  // The picker belongs to one saved connection or a fresh dialog, never both.
  return function modelPicker({modelRow,model,manual,effort}:Controls,{saved,readSource,secret,canRequest,info,update,placeholder}:Picker){
    const draft=!!secret;
    const visibleRows=()=>context.state().models.filter(m=>saved&&owns(saved,m)&&m.workbenchUsable!==false);
    const best=(id:string)=>visibleRows().find(m=>m.modelId===id&&m.id===current?.id)??visibleRows().find(m=>m.modelId===id);
    const modelId=()=>manual.disabled?(draft?model.value:model.selectedOptions[0]?.dataset.model??''):manual.value.trim();
    let generation=0,previewId:string|undefined,draftId:string|undefined,directory:ResponseData|null=null;
    const savedChoice=()=>visibleRows().find(m=>m.modelId===modelId()&&(m.reasoningEffort??'default')===effort.value&&m.strengthConfigured!==false);
    function selection(){
      const id=modelId();
      if(!id||!draft&&model.selectedOptions[0]?.dataset.owner!==saved?.id)return {connectionOnly:true};
      const row=savedChoice()??best(id);
      return {selection:{modelId:id,id:row?.id,reasoningEffort:effort.value||'default'},draftId,previewId};
    }
    function refreshSave(){
      const load=info?.querySelector<HTMLButtonElement>('[data-load-models]');
      if(load)load.disabled=!canRequest();
      update(modelId(),savedChoice(),effort.value);
    }
    function syncEffort(value?:string,notify=true){
      const id=modelId();
      effortOptions(effort,{...readSource(),modelId:id},value??best(id)?.reasoningEffort??'default');
      const field=effort.closest<HTMLElement>('.ai-config-field')!;
      field.hidden=effort.disabled||choosing;
      modelRow.classList.toggle('single',field.hidden);
      if(notify)refreshSave();
    }
    function showPool(preferred:string|undefined,preferredEffort:string){
      const c=context.owner();
      const manualMode=populate(model,c,preferred,placeholder);
      manual.disabled=!manualMode;manual.parentElement!.hidden=!manualMode;
      manual.previousElementSibling!.textContent='模型 ID · '+uniqueName(c);
      model.disabled=false;model.dataset.cascade='true';model.dataset.menuMinWidth='496';
      syncEffort(preferredEffort||undefined);
    }
    function showChoices(preferred=modelId(),preferredEffort=effort.value){
      if(!info){showPool(preferred,preferredEffort);return;}
      const source=readSource(),items=new Map<string,string>();
      if(!choosing&&!context.state().localModelOnly){
        const choices=pickerSuggestions(source,directory);
        for(const m of choices)if(!items.has(m.id)&&allowedModelChoice(source,m.id,directory)&&workbenchModel(m.id,directory))items.set(m.id,modelTitle({...source,modelId:m.id}));
      }
      const canType=Boolean(!choosing&&!context.state().localModelOnly&&!!source.provider&&(!providerGuides[source.provider]||source.provider==='custom'||(!items.size&&(directory?.updatedAt||directory?.error==='unsupported'))));
      const typeId=canType&&(!items.size||preferred===':manual'||!!preferred&&!items.has(preferred));
      const options=[new Option(placeholder||(!items.size?'暂无可用模型':'选择模型'),''),...[...items].map(([id,name])=>new Option(name,id))];
      if(canType&&items.size)options.push(new Option('手动填写模型 ID',':manual'));

      model.replaceChildren(...options);
      model.value=typeId&&items.size?':manual':items.has(preferred)?preferred:'';
      model.disabled=!items.size;

      model.closest<HTMLElement>('.ai-config-field')!.hidden=typeId&&!items.size;
      manual.disabled=!typeId;manual.parentElement!.hidden=!typeId;
      manual.previousElementSibling!.textContent='模型 ID（可选）';
      syncEffort(modelId()===preferred&&preferredEffort?preferredEffort:undefined,false);
      const count=items.size;
      const error=directory?.error;
      const failure=error&&error!=='unsupported';
      const empty=!!directory?.updatedAt&&!count&&!typeId;
      const canLoad=!count&&!typeId&&source.provider&&source.provider!=='qianwen'&&!choosing&&!context.state().localModelOnly;
      info.replaceChildren();
      info.hidden=true;
      if(failure||empty||canLoad){
          info.hidden=false;
          if(failure||empty){
              const text=document.createElement('span');
              text.textContent=failure?catalogFailure(error,count):'此服务商未返回可用的文本模型。';
              info.append(text);
          }
          const load=document.createElement('button');
          load.textContent=failure||empty?'重试':'获取模型列表';
          load.className='secondary small';
          info.append(load);
          load.type='button';
          load.onclick=()=>void lookup(true);
          load.dataset.loadModels='';
      }
      refreshSave();
    }
    const live=()=>form.isConnected&&(!draft||!!modelRow.closest('dialog[open]'));
    function reset(clear=false){
      generation++;draftId=crypto.randomUUID();previewId=undefined;directory=null;
      if(clear)manual.value='';
      showChoices(clear?'':modelId(),clear?'default':effort.value);
    }
    async function lookup(force=false){
      if(!secret||!live()||context.busy()||context.showingGuide()||choosing||!context.state().encryptionAvailable||context.state().localModelOnly||!canRequest())return;
      const c=saved,token=++generation;
      const accept=(result:ResponseData)=>{
        if(token!==generation||!live()||context.busy())return false;
        if(result.connectionId&&(result.connectionId!==c?.id||result.version!==c?.version))return false;
        directory=result;previewId=result.previewId;showChoices();return true;
      };
      try{
        if(['custom','qianwen'].includes(readSource().provider))return;
          accept(await context.request({action:'previewCatalog',...readSource(),draftId,apiKey:secret.value.trim(),force}));
      }catch{accept({error:'network'});}
    }
    // The pool reads the already cached directory. Only a deliberate refresh
    // or the new-connection picker may initiate a provider directory request.
    if(draft){
      const openCatalog=()=>{if(!directory?.error&&(!directory?.updatedAt||directory.stale))void lookup();};
      const modelField=model.closest<HTMLElement>('.ai-config-field')!;
      modelField.addEventListener('pointerdown',openCatalog);
      modelField.addEventListener('keydown',e=>{if(['Enter',' ','ArrowDown','ArrowUp'].includes(e.key))openCatalog();});
    }
    model.onchange=()=>{
      if(draft){manual.value='';showChoices(model.value,'');return;}
      const option=model.selectedOptions[0],owner=all.find(o=>o.id===option?.dataset.owner);
      if(!owner||option.disabled||model.disabled||context.busy())return;
      saved=owner;context.choose(owner);manual.value='';
      showPool(option.dataset.model,'');
      if(!manual.disabled)queueMicrotask(()=>manual.focus());
    };
    manual.oninput=()=>syncEffort();
    effort.onchange=refreshSave;
    function init(){
      draftId=crypto.randomUUID();
      const preferred=visibleRows().find(m=>m.id===current?.id)??(choosing?visibleRows()[0]:undefined);
      showChoices(preferred?.modelId??'',preferred?.reasoningEffort??'default');
      if(!draft&&!preferred&&current)model.options[0].textContent='原模型不可用，请重新选择';
    }
    return {init,reset,selection,modelRow,refreshPool:()=>showPool(manual.disabled?modelId():':manual',effort.value),invalidate:()=>generation++,refreshSave};
  };
}
