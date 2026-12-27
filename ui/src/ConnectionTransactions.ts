import type {Configuration} from './configuration-contract';
import type {Account,SavedModel} from './ConnectionDirectory';

type Address = {id?:string; legacyModelId?:string};
type Command = {action:string; revision?:number; id?:string|null; legacyModelId?:string};
type Write = Command & {selection?:unknown; connectionOnly?:boolean};
type Effect = () => void;
type Change = () => Promise<false|void>;

interface Session {
  request(input:Command, options?:unknown):Promise<Configuration>;
  source():Configuration;
  replace(snapshot:Configuration):void;
  balance:{delete(id:string|null|undefined):boolean};
  forget(id:string):void;
  clear():void;
  report(error:unknown, anchor:HTMLElement, retry?:Effect, label?:string):void;
  refresh:Effect;
  notify(message:string):void;
  redraw(id?:string):void;
  confirm(message:string, prompt:{title:string;confirmLabel:string;danger:true;opener:HTMLButtonElement}):Promise<boolean>;
}
interface Form {
  form:HTMLFormElement;
  panel:HTMLElement;
  all:Account[];
  current?:SavedModel;
  active?:Account;
  owns(owner:Account, model:SavedModel):boolean;
  name(owner:Account):string;
  canManage:boolean;
}

function addressOf(owner?:Account):Address {
  return !owner ? {} : owner.legacy ? {legacyModelId:owner.legacy.id} : {id:owner.id};
}

// One write lock per mounted workspace, including the editor's conflict reload.
// Keep the original form snapshot with its retry even if selection later changes.
export function createConnectionTransactions(host:HTMLElement, feedback:HTMLElement, session:Session) {
  let busy = false;
  async function send<T extends Command>(input:T, options?:unknown) {
    const result = await session.request(input,options);
    if (['saveConnection','deleteConnection','save','delete'].includes(input.action)) {
      session.balance.delete(input.id);
    }
    document.dispatchEvent(new Event('ai-configuration-changed'));
    return result;
  }

  async function change(work:Change, message?:string, redraw=true) {
    if (busy) return;
    busy = true;
    session.clear();
    const controls = [...host.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('[data-write]')];
    const locked = controls.map(control=>[control,control.disabled] as const);
    for (const control of controls) control.disabled = true;
    try {
      if (await work()===false) return;
      if (redraw) session.redraw();
      if (message) session.notify(message);
    } catch (error) {
      session.report(error,feedback,()=>change(work,message,redraw));
    } finally {
      busy = false;
      for (const [control,disabled] of locked) if (control.isConnected) control.disabled = disabled;
    }
  }

  function bind({form,panel,all,current,active,owns,name,canManage}:Form) {
    async function removeService(owner:Account, opener:HTMLButtonElement) {
      if (!canManage || owner.localSimulation || busy) return;
      const count = session.source().models.filter(model=>owns(owner,model)).length;
      const warning = '删除“'+name(owner)+'”的连接'+(count?'和 '+count+' 个模型选择':'')+
        '？其他连接与历史用量保留。'+(owner===active?'当前模型将清空。':'');
      if (!await session.confirm(warning,{title:'删除服务商',confirmLabel:'删除服务商',danger:true,opener})) return;
      if (!form.isConnected || busy) return;
      const revision = session.source().revision;
      await change(async()=>{
        session.replace(await send({
          action:'deleteConnection',revision,...addressOf(owner),confirmed:true,removeModels:true,
        }));
        session.forget(owner.id);
      },'已删除服务商');
    }

    async function persist(input:Write, owner:Account|undefined, anchor:HTMLElement,
      success?:Effect|null, expired?:Effect, conflict=session.refresh) {
      busy = true;
      session.clear();
      form.inert = true;
      try {
        session.replace(await send(input));
        success?.();
        const edited = owner && !owner.legacy ? owner.id :
          session.source().connections?.find(row=>!all.some(previous=>previous.id===row.id))?.id;
        busy = false;
        session.redraw(input.selection ? undefined : edited);
        panel.querySelector<HTMLButtonElement>('.ai-service-row[aria-pressed=true]')?.focus({preventScroll:true});
        session.notify(input.connectionOnly ?
          (current?'连接已保存，当前模型未切换':'连接已保存，选择模型后可使用') : '已保存');
      } catch (error) {
        const code = (error as {message?:string}).message;
        if (code==='ai_preview_expired') expired?.();
        if (code==='ai_revision_conflict') session.report(error,anchor,conflict,'重新读取');
        else session.report(error,anchor);
      } finally {
        busy = false;
        form.inert = false;
      }
    }
    return {persist,removeService};
  }
  return {
    get busy(){return busy;},
    set busy(value:boolean){busy=value;},
    addressOf,send,change,bind,
  };
}
