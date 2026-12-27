import type {Context,Session,sessionContext,agentScope} from '../../app/public/agent-scenes.mjs';

type Chat = Omit<Session,'messages'> & {
  messages: Array<Session['messages'][number] & {text:string}>;
  messageTotal?:number;
};
type SessionIndex = {
  sessions:Chat[];
  running?:{id:string;sessionId:string;transfer?:boolean}|null;
  busySessionIds?:string[];
};

type Host = {
  global:boolean;
  docked:boolean;
  scope:typeof agentScope;
  sessionContext:typeof sessionContext;
  invalidateInventory():void;
  readonly version:number;
  readonly resolved:Context|null;
  readonly active:string|null;
  readonly data:SessionIndex;
  context():Context;
  previousEnd(id:string):number|undefined;
  read(query:string):Promise<SessionIndex>;
  select(index:SessionIndex):void;
  switchContext(context?:Context|null):Promise<void>;
  publish(index:SessionIndex):void;
  stopping(id:string):boolean;
  remember(id:string,text:string,count:number|undefined):void;
  stop(sessionId:string,id:string):Promise<void>;
  render():void;
  shouldCreate():boolean;
  create():Promise<unknown>;
  readError(message:string,retry:()=>Promise<void>):void;
  resetContext():Promise<void>;
};

export function sessionReader(host:Host) {
  let generation = 0;
  let polling = false;
  async function refresh():Promise<void> {
    if (host.global) host.invalidateInventory();
    const version = host.version;
    const request = ++generation;
    const current = () => request === generation && version === host.version;
    if (!host.global && !host.resolved) return;
    try {
      const scope = host.global ? '' : '&context=' + encodeURIComponent(JSON.stringify(host.context()));
      const next = await host.read('?index' + scope);
      if (!current()) return;
      if (!host.global) {
        next.sessions = next.sessions.filter(session => host.sessionContext(session)?.page !== '/assistant');
      }
      if (!next.sessions.some(session => session.id === host.active)) host.select(next);
      const id = host.active;
      const selected = host.sessionContext(next.sessions.find(session => session.id === id));
      if (host.docked && id && host.scope(selected) !== host.scope(host.resolved)
        && selected?.page !== host.resolved?.page && selected?.objectKey === host.resolved?.objectKey) {
        await host.switchContext(selected);
        return;
      }

      // Publish the index and active conversation together. A late detail read
      // must not replace the selection after a navigation or a newer refresh.
      const busy = new Set(next.busySessionIds ?? (next.running ? [next.running.sessionId] : []));
      next.running = null;
      if (id) {
        const end = host.previousEnd(id);
        const detail = await host.read('?session=' + encodeURIComponent(id) + scope + (end == null ? '' : '&before=' + end));
        if (id !== host.active || !current()) return;
        const conversation = detail.sessions.find(session => session.id === id);
        if (conversation) next.sessions = next.sessions.map(session => session.id === id ? conversation : session);
        next.running = detail.running?.sessionId === id ? detail.running : null;
        if (next.running || detail.busySessionIds?.includes(id)) busy.add(id);
        else busy.delete(id);
      }
      next.busySessionIds = [...busy];
      host.publish(next);
      if (next.running?.transfer && !host.stopping(next.running.id)) {
        const session = next.sessions.find(session => session.id === id);
        const previous = session?.messages.findLast(message => message.role === 'user');
        if (previous) host.remember(next.running.sessionId, previous.text, session?.messageTotal);
        await host.stop(next.running.sessionId, next.running.id);
        return;
      }
      host.render();
      if (host.shouldCreate()) await host.create();
      // Creation may have published another index during the await.
      if (host.data.busySessionIds!.length && !polling) {
        polling = true;
        setTimeout(async () => {
          polling = false;
          await refresh();
        }, 500);
      }
    } catch (error) {
      if (current()) host.readError((error as Error).message, async () => {
        await host.resetContext();
        if (host.resolved) await refresh();
      });
    }
  }
  return {refresh, get polling() { return polling; }};
}
