import type {Context} from '../../app/public/agent-scenes.mjs';

export type PendingTurn = {
  id:string;
  count:number;
  role:'user';
  text:string;
  fromInput:boolean;
  key:string;
  recoveryKey?:string;
  runId?:string;
  stopRequested?:boolean;
  row?:HTMLElement;
};

type SessionId = string | null;
type ChatAction = '/guide' | '/experience-review' | '/message';
type Submission = {sessionId:string; text:string; context:Context};
type Host = {
  readonly active:SessionId;
  readonly version:number;
  readonly running?:{id:string;sessionId:string}|null;
  pending: Map<SessionId,PendingTurn>;
  stopping:Set<string>;
  submitting:Set<SessionId>;
  processing(id:SessionId):boolean;
  disabled():boolean;
  sync():void;
  context():Context;
  identify(text:string, context:Context):ChatAction;
  create():Promise<string|undefined|null>;
  remember(id:string):void;
  send(action:ChatAction, payload:Submission, dispatch:()=>void):Promise<{runId?:string}>;
  begin(id:string,text:string,fromInput:boolean,recoveryKey?:string):PendingTurn;
  restore(turn?:PendingTurn):void;
  forget(key:string):void;
  sent(id:string,text:string,count:number):void;
  stop(sessionId:string,runId:string):Promise<unknown>;
  refresh():Promise<void>;
  error(message:string):void;
  finish():void;
};

export function agentSubmission(host:Host) {
  async function stopRun(sessionId:string,runId:string) {
    if (!runId || host.stopping.has(runId)) return;
    host.stopping.add(runId);
    host.sync();
    try {
      await host.stop(sessionId,runId);
      await host.refresh();
    } catch (error) {
      const turn = host.pending.get(sessionId);
      if (turn && turn.runId === runId) turn.stopRequested = false;
      if (host.active === sessionId) throw error;
    } finally {
      host.stopping.delete(runId);
      host.sync();
    }
  }

  async function submitText(text:string, recoveryKey?:string) {
    if (host.processing(host.active) || host.disabled() || !text.trim()) return;
    const version = host.version;
    const context = host.context();
    let id:SessionId | undefined = host.active;
    let slot = host.active;
    let turn:PendingTurn|undefined;
    host.submitting.add(slot);
    host.sync();
    try {
      const action = host.identify(text,context);
      id = host.active ?? await host.create();
      if (!id || version !== host.version || host.active !== id) return;
      if (slot !== id) {
        if (host.processing(id)) return;
        host.submitting.delete(slot);
        slot = id;
        host.submitting.add(slot);
      }
      host.remember(id);
      const owner = id;
      const accepted = await host.send(action, {sessionId:id,text,context}, () => {
        if (host.version !== version) throw Error('当前对话已变化。');
        turn = host.begin(owner,text,!recoveryKey,recoveryKey);
      });
      // A resolved send has invoked dispatch, even if no run id was returned.
      const dispatched = turn as PendingTurn;
      dispatched.runId = accepted.runId;
      if (recoveryKey) host.forget(recoveryKey);
      host.sent(id,text,dispatched.count);
      if (dispatched.stopRequested && dispatched.runId) await stopRun(id,dispatched.runId);
      else await host.refresh();
    } catch (error) {
      if (!turn?.runId) host.restore(turn);
      if (host.active === id) host.error((error as Error).message);
    } finally {
      if (turn && id && host.pending.get(id) === turn) host.pending.delete(id);
      host.submitting.delete(slot);
      host.finish();
    }
  }

  function requestStop() {
    const owner = host.active;
    const turn = host.pending.get(owner);
    if (turn) turn.stopRequested = true;
    // While a POST is pending the last read can still describe a previous run.
    const runId = turn ? turn.runId : host.running?.sessionId === owner ? host.running.id : null;
    host.sync();
    return owner && runId ? () => stopRun(owner,runId) : null;
  }

  return {submitText,stopRun,requestStop};
}
