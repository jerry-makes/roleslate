import type {createMailboxReader} from './MailboxReader';
import type {Message, StoredMail} from './workbench-contract';

type Drawer = {dialog:HTMLDialogElement; body:HTMLElement};
type Snapshot = {
  messages:Message[];
  running?:string | null;
  mailRunning:(string | null)[];
  accounts:unknown[];
  connections?:unknown[];
};

interface Ports<Views, Data extends Snapshot> {
  isMail:boolean;
  root:HTMLElement;
  feedback:HTMLElement;
  reader:ReturnType<typeof createMailboxReader>;
  pages?:{changing:boolean; finish():void};
  workspace?:{
    clearRefreshFailure():void;
    filtered():Message[];
    showReader(open:boolean):void;
    isEditing():boolean;
  };
  syncPanel?:{pending():boolean; unavailable():void};
  accountDrawer?:Drawer;
  automationDrawer?:Drawer;
  automationLogs?:Drawer;
  automationWorkspace?:{showHistory():void; openNotifiedRun(id:string):Promise<void>};
  manageMailbox():void;
  render():void;
  request():Promise<Data>;
  accept(value:Data):void;
  updateMailboxProgress():void;
  preview():boolean;
  inventory(name:'mail'|'automations'):void;
  begin():number;
  current():number;
  data():Data;
  views():Promise<Views>;
  setViews(value:Views | undefined):void;
  validateReturnedMail:boolean;
  resumedSource:string;
  source():string;
  assistant():boolean;
  selected():string | null;
  select(id:string | null):void;
  detail():StoredMail | null;
  setDetail(message:StoredMail | null):void;
  readError(value:boolean):void;
  wizard():{waiting?:boolean}|null;
  mailOptionPending():boolean;
  accountPanel():HTMLElement;
  viewChanged():boolean;
}

export function createWorkbenchRefresh<Views, Data extends Snapshot>(port: Ports<Views,Data>) {
  const {isMail, root, feedback, reader, pages, workspace, accountDrawer, syncPanel, automationWorkspace} = port;
  let validateReturnedMail = port.validateReturnedMail;
  let polling = false;

  function chooseDestination(value:Data, preview:boolean) {
    if (validateReturnedMail) {
      validateReturnedMail = false;
      const id = port.selected();
      if (id && (!value.messages.some(m => m.id === id) || port.source() !== port.resumedSource)) {
        port.select(null);
        const url = new URL(location.href);
        url.searchParams.delete('mail');
        history.replaceState(history.state,'',url);
      }
    }
    // A management link must not select or mark the first message read.
    const url = new URL(location.href);
    if (url.search === (isMail ? '?view=accounts' : '?view=history')) {
      port.select(null);
      port.setDetail(null);
      url.searchParams.delete('view');
      history.replaceState(history.state,'',url);
      return true;
    }
    if (isMail && !port.selected()) {
      if (document.documentElement.hasAttribute('data-roadmap-practice')) {
        port.select(workspace!.filtered().find(m => m.subject.includes('笔试通知'))?.id ?? null);
        workspace!.showReader(false);
      } else if (!preview && !port.assistant()) {
        port.select(workspace!.filtered()[0]?.id ?? null);
        workspace!.showReader(false);
      }
    }
    return false;
  }

  function acceptLetter(id:string, ticket:number, message:StoredMail) {
    if (ticket !== reader.ticket || port.selected() !== id) return;
    port.setDetail(message);
    reader.remember(message);
    port.readError(false);
  }

  function failLetter(id:string, ticket:number, notify:boolean, error:unknown) {
    if (ticket !== reader.ticket || port.selected() !== id) return;
    port.setDetail(null);
    port.readError(true);
    if (notify) feedback.textContent = (error as Error).message;
  }

  async function load() {
    if (isMail) {
      pages!.finish();
      reader.cancel();
    }
    reader.clear();
    const preview = port.preview();
    port.inventory(isMail ? 'mail' : 'automations');
    const version = port.begin();
    const [value, views] = isMail ? await Promise.all([port.request(), port.views()]) : [await port.request()];
    if (version !== port.current()) return;
    port.setViews(views);
    port.accept(value);
    const management = chooseDestination(value,preview);
    const id = port.selected();
    if (id) {
      const ticket = reader.invalidate();
      try { acceptLetter(id,ticket,await reader.read(id)); }
      catch (error) { failLetter(id,ticket,true,error); }
    }
    workspace?.clearRefreshFailure();
    port.render();
    schedulePoll();
    if (management) {
      if (isMail) port.manageMailbox();
      else automationWorkspace!.showHistory();
      return;
    }
    if (!isMail) {
      const url = new URL(location.href);
      if (url.searchParams.has('run')) {
        const run = url.searchParams.get('run')!;
        url.searchParams.delete('run');
        history.replaceState(history.state,'',url);
        void automationWorkspace!.openNotifiedRun(run);
      }
    }
    if (isMail && !preview && !reader.opening) reader.markVisible(port.detail());
  }

  function refreshAccounts(drawer:Drawer) {
    const id = document.activeElement?.closest<HTMLElement>('[data-account-id]')?.dataset.accountId;
    const top = drawer.body.scrollTop;
    const action = document.activeElement?.textContent;
    const checkbox = document.activeElement?.hasAttribute('data-mail-on-open');
    port.render();
    const rows = port.accountPanel().querySelectorAll<HTMLElement>('[data-account-id]');
    const row = [...rows].find(n => n.dataset.accountId === id);
    const target = checkbox ? row?.querySelector<HTMLElement>('[data-mail-on-open]') :
      [...(row?.querySelectorAll('button') ?? [])].find(n => n.textContent === action);
    target?.focus({preventScroll:true});
    drawer.body.scrollTop = top;
  }

  function schedulePoll() {
    if (polling) return;
    const data = port.data();
    if (!data.running && !data.mailRunning.length && !data.connections?.length && !syncPanel?.pending()) return;
    polling = true;
    setTimeout(poll,1000);
  }

  async function poll() {
    polling = false;
    try {
      const version = port.current();
      const value = await port.request();
      if (version !== port.current() || pages?.changing || reader.waiting) {
        schedulePoll();
        return;
      }
      const prior = port.data();
      const changed = isMail && accountDrawer?.dialog.open &&
        (prior.mailRunning.join(',') !== value.mailRunning.join(',') ||
          JSON.stringify(prior.accounts) !== JSON.stringify(value.accounts));
      port.accept(value);
      port.updateMailboxProgress();
      if (changed && !port.wizard() && !port.mailOptionPending() &&
          accountDrawer?.dialog.id === 'mail-account-dialog' && accountDrawer.dialog.open) {
        refreshAccounts(accountDrawer);
      }
      if (reader.opening || document.activeElement?.closest('form') || port.wizard()?.waiting ||
          workspace?.isEditing() || accountDrawer?.dialog.open || port.automationDrawer?.dialog.open ||
          port.automationLogs?.dialog.open) return;

      const id = port.selected();
      if (id) {
        const ticket = reader.ticket;
        try { acceptLetter(id,ticket,await reader.read(id)); }
        catch (error) { failLetter(id,ticket,false,error); }
        if (ticket !== reader.ticket) return;
      }
      workspace?.clearRefreshFailure();
      if (!isMail || port.viewChanged() || root.querySelector('.mail-refresh-error')) port.render();
    } catch {
      if (isMail) syncPanel!.unavailable();
      else feedback.textContent = '暂时无法更新进度，任务状态尚未确认，正在重试。';
    } finally {
      schedulePoll();
    }
  }
  return {load,schedulePoll};
}
