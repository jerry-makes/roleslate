import type {Configuration as Snapshot} from './configuration-contract';
import {mountConnectionFields} from './ConnectionFields';
import type {Account} from './ConnectionDirectory';
import type {createConnectionTransactions} from './ConnectionTransactions';
import type {connectionPickers} from './ModelPicker';

type Transactions=ReturnType<typeof createConnectionTransactions>;
type Persist=ReturnType<Transactions['bind']>['persist'];
type Guides=Parameters<typeof mountConnectionFields>[2]['guides'];
type Editable=Account & {
  name:string;
  baseUrl:string;
  protocol:string;
  connection?:{status?:string};
  secretRef?:string;
};
interface Session {
  form:HTMLFormElement;
  canManage:boolean;
  revision:number;
  transactions:Transactions;
  persist:Persist;
  modelPicker:ReturnType<typeof connectionPickers>;
  providerGuides:Record<string,Guides[string] & {baseUrl?:string}>;
  providerName(account:Account):string;
  surface(title:string):{
    d:HTMLDialogElement;
    fields:HTMLElement;
    open():void;
    releaseAfterExit(callback:()=>void):void;
  };
  protectNavigation(dirty:()=>boolean):()=>void;
  read():Promise<Snapshot>;
  report(error:unknown,anchor:HTMLElement,retry?:()=>void,label?:string):void;
  clearReport():void;
  replace(value:Snapshot,id?:string):void;
}

const defaultProtocol=(id:string)=>['deepseek','openai'].includes(id)?'responses':'chat_completions';

// The form's baseline contains the editable metadata only. Keep credential
// input native, check it again after a conflicting change and clear on exit.
export function openConnectionEditor(session:Session,existing?:Editable){
  const {form,transactions,canManage,persist,modelPicker,providerName,providerGuides,
    surface,protectNavigation,report,clearReport}=session;
  if(!canManage||transactions.busy||!form.isConnected)return;
  const {d,fields,open,releaseAfterExit}=surface(existing?'编辑服务连接':'添加服务连接');
  d.classList.add('ai-connection-editor');
  const editor=fields.parentElement as HTMLFormElement;
  editor.autocomplete='off';
  const {draftFields,provider,secret,info,advanced,mode,name,url,protocol,protocolAdvice,instructions,error,save,release:disposeFields}=
    mountConnectionFields(fields,editor,{
      guides:providerGuides,editing:!!existing,name:existing?.name??'DeepSeek',
      provider:existing?.provider??'deepseek',providerName:existing?providerName(existing):undefined,
      cancel:()=>d.close()
    });
  releaseAfterExit(disposeFields);
  const source=()=>({provider:existing?.provider??provider.value,baseUrl:url.value.trim(),protocol:protocol.value});
  const valid=()=>!!url.value.trim()&&url.validity.valid&&!!(secret.value.trim()||(existing&&!secret.value));
  function update(id?:string){
    const cfg=source(),custom=cfg.baseUrl!==providerGuides[cfg.provider]?.baseUrl||cfg.protocol!==defaultProtocol(cfg.provider);
    mode.textContent=!cfg.baseUrl?'请填写接口地址':custom?'已自定义':'';
    save.disabled=blocked||recheckKey||!valid()||!!existing&&!name.value.trim();
    save.textContent=id?'保存并启用':'保存连接';
  }
  const picker=existing?null:modelPicker(draftFields!,{readSource:source,secret,canRequest:valid,info,update,placeholder:'仅保存连接'});
  function loadProvider(){
    const id=source().provider,guide=providerGuides[id];
    if(!existing)name.value=id==='custom'?'':guide.name;
    secret.value='';
    url.value=existing?.baseUrl??guide?.baseUrl??'';
    protocol.value=existing?.protocol??defaultProtocol(id);
    protocol.disabled=id==='qianwen';
    url.readOnly=id==='qianwen'&&!!existing;
    protocolAdvice.textContent=guide&&id!=='custom'?guide.name+' 新连接默认使用 '+(defaultProtocol(id)==='responses'?'Responses':'Chat Completions')+'，通常无需调整。':'先核对服务商的接口地址与协议。';
    instructions.select(id);
    advanced.open=id==='custom'&&!existing;
    if(picker)picker.reset(true);else update();
  }
  if(!existing)provider.onchange=loadProvider;
  name.oninput=()=>picker?picker.refreshSave():update();
  for(const input of [url,protocol,secret])input.oninput=()=>{
    if(input===secret&&recheckKey){recheckKey=false;info.textContent=conflictMessage();}
    if(input===url&&['qianwen','qwen'].includes(provider.value))secret.value='';
    if(picker)picker.reset(input!==secret);else update();
  };
  let revision=session.revision,baseline=existing,blocked=false,recheckKey=false;
  let refreshed:Snapshot|null=null;
  // Credentials remain only in the password input. Never put them in a baseline or a draft.
  const signature=()=>JSON.stringify([provider.value,name.value,url.value,protocol.value,picker?.selection().selection]);
  let initial=signature();
  const dirty=()=>d.open&&(!!secret.value||signature()!==initial);
  const controls:['name'|'baseUrl'|'protocol',HTMLInputElement|HTMLSelectElement,string][]=[['name',name,'连接名称'],['baseUrl',url,'接口地址'],['protocol',protocol,'接入协议']];
  const conflicts=new Set<string>();
  const conflictMessage=()=>conflicts.size?[...conflicts].join('、')+'与已保存的内容不同。保存会采用你填写的值，取消则保留已保存的值。':
    '已读取最新配置。你的修改仍在，请核对后再保存。';
  async function reloadEditor(){
    if(transactions.busy||!d.open||!form.isConnected)return;
    transactions.busy=true;editor.inert=true;
    try{
      const latest=await session.read();
      if(!d.open||!form.isConnected)return;
      clearReport();refreshed=latest;
      const next=existing?.legacy?latest.models.find(m=>m.id===existing.legacy!.id&&!m.connectionId):latest.connections?.find(c=>c.id===existing?.id);
      info.hidden=false;
      if(!latest.encryptionAvailable||latest.localModelOnly||existing&&(!next||next.provider!==existing.provider||next.keyUnavailable||next.connection?.status==='unavailable')){
        blocked=true;
        info.textContent='连接已变更或不可编辑，无法保存。请取消后重新选择。';
        return;
      }
      revision=latest.revision;
      if(existing&&baseline&&next){
        const changedSource=next.baseUrl!==baseline.baseUrl||next.protocol!==baseline.protocol;
        const changedKey=next.secretRef!==baseline.secretRef;
        if(secret.value&&(changedKey||changedSource))recheckKey=true;
        for(const [key,control,label] of controls){
          if(control.value===baseline[key])control.value=next[key];
          else if(next[key]!==baseline[key])conflicts.add(label);
          if(control.value===next[key])conflicts.delete(label);
        }
        if(changedKey&&(url.value!==next.baseUrl||protocol.value!==next.protocol))conflicts.add('连接地址或协议');
        if(url.value!==baseline.baseUrl||protocol.value!==baseline.protocol)advanced.open=true;
        initial=JSON.stringify([provider.value,next.name,next.baseUrl,next.protocol,undefined]);
        baseline=next;
      }
      info.textContent=recheckKey?'密钥或接口已更改。请重新填写 API Key，或清空以保留最新密钥。':conflictMessage();
    }catch(e){if(d.open&&form.isConnected)report(e,error,reloadEditor,'重新读取');}
    finally{
      editor.inert=false;
      transactions.busy=false;
      if(d.open){
        if(!picker||blocked)update();
        (recheckKey?secret:name).focus();
      }
    }
  }
  loadProvider();
  const release=protectNavigation(dirty);
  // Explicit cancel, X and Escape still clear this sensitive editor immediately.
  d.addEventListener('cancel',e=>{if(editor.inert)e.preventDefault();});
  d.addEventListener('close',()=>{
    release();
    secret.value='';
    picker?.invalidate();
    if(refreshed&&form.isConnected)session.replace(refreshed,existing?.id);
  },{once:true});
  editor.onsubmit=async event=>{
    event.preventDefault();
    if(transactions.busy||!d.open||save.disabled||!editor.reportValidity()||!form.isConnected)return;
    const cfg=source(),apiKey=secret.value.trim();
    const label=name.value.trim()||(cfg.provider==='custom'?new URL(cfg.baseUrl).hostname:providerGuides[cfg.provider].name);
    if(apiKey&&(cfg.baseUrl.includes(apiKey)||label.includes(apiKey))){report(Error('ai_invalid_settings'),error);return;}
    const input={action:'saveConnection',revision,...transactions.addressOf(existing),name:label,...cfg,apiKey,...(picker?.selection()??{connectionOnly:true})};
    const close=d.querySelector<HTMLButtonElement>('header button')!;
    close.disabled=true;editor.inert=true;picker?.invalidate();
    try{
      await persist(input,existing,error,()=>{refreshed=null;secret.value='';d.close();},()=>picker?.reset(),reloadEditor);
    }finally{close.disabled=false;editor.inert=false;}
  };
  open();
}
