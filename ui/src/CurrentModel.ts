import type {Account,Pool} from './ConnectionDirectory';
import {mountCurrentModel} from './ConnectionFields';
import {capabilityLabel} from './CapabilityReport';
import type {openCapabilityProbe} from './CapabilityProbe';
import type {connectionPickers} from './ModelPicker';
import type {SearchSession} from './SearchChoice';

type Transactions=SearchSession['transactions'];
type Probe=Parameters<Parameters<typeof openCapabilityProbe>[0]['opened']>[0];
interface PrimarySession extends SearchSession {
  mainGroup:HTMLElement;
  currentFields:HTMLElement;
  searchGroup:HTMLElement|null;
  capability:HTMLElement;
  feedback:HTMLElement;
  onModelChoice?:((id:string)=>void)|null;
  canManage:boolean;
  persist:ReturnType<Transactions['bind']>['persist'];
  unavailable:Pool['unavailable'];
  owner():Account;
  source():{provider:string;baseUrl?:string;protocol?:string};
  modelPicker:ReturnType<typeof connectionPickers>;
  activeTest():Probe|undefined|null;
  offerTest():void;
}

export function bindCurrentModel(session:PrimarySession){
  const {form,mainGroup,currentFields,searchGroup,capability,modelPicker,canManage,
    unavailable,source,transactions,onModelChoice,feedback,persist}=session;
  const controls=mountCurrentModel(mainGroup,currentFields,searchGroup?{...session,group:searchGroup}:undefined);
  const {save,pendingTest}=controls;
  pendingTest.onclick=session.offerTest;
  const picker=modelPicker(controls,{
    saved:session.owner(),readSource:source,canRequest:()=>canManage,placeholder:'选择模型',
    update(id,saved,effort){
      const activeTest=session.activeTest(),c=session.owner();
      if(activeTest&&(activeTest.modelId!==id||activeTest.reasoningEffort!==effort||activeTest.owner!==c.id))activeTest.dismiss();
      const missing=unavailable(c);
      const data=session.read();
      capability.hidden=!id;
      capability.textContent=capabilityLabel(missing?{status:'unavailable'}:saved?.connection,c.localSimulation||data.localModelOnly);
      save.hidden=!id||(!onModelChoice&&(!canManage||!!c.localSimulation||!!saved&&saved.id===data.defaultId));
      save.disabled=save.hidden||!!missing;
      pendingTest.hidden=!id||!!onModelChoice;
      pendingTest.disabled=pendingTest.hidden||!!missing||!data.encryptionAvailable||!!data.localModelOnly&&!saved;
      pendingTest.title=missing?'请先更新此连接的 API Key':'';
    }
  });
  picker.init();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(transactions.busy||save.disabled||!form.isConnected||!form.reportValidity())return;
    const choice=picker.selection(),id=choice.selection?.id;
    if(onModelChoice){if(id)onModelChoice(id);return;}
    const c=session.owner();
    if(!canManage||unavailable(c)||!choice.selection)return;
    picker.invalidate();
    const unchanged=c.legacy&&c.legacy.id===id&&c.legacy.strengthConfigured!==false&&
      choice.selection.reasoningEffort===(c.legacy.reasoningEffort??'default');
    const revision=session.read().revision;
    const input=unchanged?{action:'assign',feature:'default',id,revision}:
      {action:'saveConnection',revision,...transactions.addressOf(c),name:c.name,...source(),apiKey:'',...choice};
    await persist(input,c,feedback,null,()=>picker.reset());
  };
  return {picker,pendingTest,release:controls.release};
}
