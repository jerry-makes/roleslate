import type {Configuration} from './configuration-contract';
import type {ProbeSelection as Selected} from './catalog-contract';
import type {Account} from './ConnectionDirectory';
import {mountProbe, type Check} from './CapabilityReport';

type Choice = {modelId:string;reasoningEffort:string;id?:string};
type Route = {provider:string;protocol:string;baseUrl:string};
type TestResult = {model:Record<string,unknown>; configurationSignature:string};
type Options = {signal:AbortSignal};
interface Host {
  owner:Account;
  configuration:Configuration;
  form:HTMLFormElement;
  label:HTMLElement;
  name:string;
  choice():Choice|undefined;
  source():Route;
  effort(value:string):string;
  toggleOnly(model:Route & {modelId:string}):boolean|undefined;
  api(input:{action:'describe';feature:'test';id:string},options:Options):Promise<TestResult>;
  api(input:{action:'describeSelection';selection:Selected},options:Options):Promise<TestResult>;
  api(input:{action:'testSelection';selection:Selected;confirmed:true;configurationSignature:string},
      options:Options):Promise<TestResult & {record:Check}>;
  send(input:{action:'test';id:string;confirmed:true;configurationSignature:string},options:Options):Promise<Configuration>;
  replace(next:Configuration):void;
  show(record:Check,local:boolean):void;
  message(error:unknown):string;
  surface(title:string):{
    d:HTMLDialogElement; fields:HTMLElement; open():void; releaseAfterExit(fn:()=>void):void;
  };
  opened(test:{d:HTMLDialogElement;dismiss():void;modelId:string;reasoningEffort:string;owner:string}):void;
  closed(d:HTMLDialogElement):void;
}

export function openCapabilityProbe(host:Host) {
  const {configuration,owner} = host;
  const choice = host.choice();
  if (!choice?.modelId) return;
  const {modelId,reasoningEffort} = choice;
  const current = choice.id===configuration.defaultId || configuration.localModelOnly
    ? configuration.models.find(model=>model.id===choice.id) : undefined;
  // A different effort on the same model is also a one-off preview.
  const saved = current && current.modelId===modelId && (current.reasoningEffort??'default')===reasoningEffort &&
    current.strengthConfigured!==false ? current : undefined;
  const selection:Selected = {
    ...(owner.legacy ? {legacyModelId:owner.legacy.id} : {connectionId:owner.id}),
    version:owner.version, revision:configuration.revision, modelId, reasoningEffort,
  };
  const local = !!(owner.localSimulation || configuration.localModelOnly);
  const {d,fields,open,releaseAfterExit} = host.surface('测试能力');
  const view = mountProbe(fields,{
    values:[
      ['服务连接',host.name],['接收方',local?'本机模拟':new URL(owner.baseUrl!).host],
      ['测试模型',modelId],[host.toggleOnly({...host.source(),modelId})?'思考模式':'推理强度',host.effort(reasoningEffort)],
    ],
    persistTest:!!saved,local,errorText:host.message,
  });
  releaseAfterExit(view.release);
  const footer = document.createElement('div');
  footer.className = 'ui-dialog-footer';
  fields.parentElement!.append(footer);
  const start = document.createElement('button');
  start.type = 'button';
  start.textContent = '重新测试';
  start.className = 'primary';
  start.onclick = begin;
  footer.append(start);

  let controller:AbortController|undefined;
  function sameChoice(){
    const next = host.choice();
    return host.form.isConnected && d.open && next?.modelId===modelId && next.reasoningEffort===reasoningEffort;
  }
  function dismiss(){
    controller?.abort();
    if (d.open) d.close();
  }
  host.opened({d,dismiss,modelId,reasoningEffort,owner:owner.id});
  d.addEventListener('close',()=>{
    controller?.abort();
    host.closed(d);
  },{once:true});

  const matches = (result:TestResult) => result.model &&
    Object.entries({...selection,...host.source()}).every(([key,value])=>result.model[key]===value);

  async function begin(){
    if (start.disabled || !sameChoice()) return;
    controller = new AbortController();
    const options = {signal:controller.signal};
    start.hidden = start.disabled = true;
    view.render({type:'running'});
    try {
      let record;
      if (saved) {
        const {id} = saved;
        const info = await host.api({action:'describe',feature:'test',id},options);
        if (!sameChoice()) return;
        const keys = ['id','provider','modelId','baseUrl','version'] as const;
        if (keys.some(key=>saved[key]!==info.model[key]) || reasoningEffort!==info.model.reasoningEffort) {
          throw Error('ai_configuration_changed');
        }
        const result = await host.send({action:'test',id,confirmed:true,configurationSignature:info.configurationSignature},options);
        if (!sameChoice()) return;
        // Only a completed test writes the capabilities array. An idle
        // or inaccessible model in the initial snapshot can lack this field.
        record = result.models.find(model=>model.id===id)?.connection as Check|undefined;
        if (!record) throw Error('ai_configuration_changed');
        host.replace(result);
      } else {
        const info = await host.api({action:'describeSelection',selection},options);
        if (!sameChoice()) return;
        if (!matches(info)) throw Error('ai_configuration_changed');
        const result = await host.api({action:'testSelection',selection,confirmed:true,configurationSignature:info.configurationSignature},options);
        if (!sameChoice()) return;
        if (!matches(result) || result.configurationSignature!==info.configurationSignature) throw Error('ai_configuration_changed');
        record = result.record;
      }
      host.show(record,local);
      view.render({type:'result',record});
    } catch(error){
      if (d.open && !controller.signal.aborted) {
        if (sameChoice()) host.label.textContent = '能力测试未完成';
        view.render({type:'error',message:host.message(error)});
      }
    } finally {
      if (d.open) start.hidden = start.disabled = false;
    }
  }
  open();
  void begin();
}
