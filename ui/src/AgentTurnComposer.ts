import type {Context} from '../../app/public/agent-scenes.mjs';
import type {PendingTurn} from './AgentSubmission';

type SessionId = string | null;
type Composer = {
  readonly active:SessionId;
  readonly resolved:Context|null;
  readonly running?:{id:string;sessionId:string}|null;
  readonly creating:boolean;
  pending:Map<SessionId,PendingTurn>;
  stopping:Set<string|undefined>;
  processing(id:SessionId):boolean;

  guide(text:string,page:string):boolean;
  localReview(context:Context,text:string):boolean;
  offline():boolean;
  input:HTMLTextAreaElement;
  send:HTMLButtonElement;
  sendGlyph:string;
  stopGlyph:string;
  feed:HTMLElement;
  drafts:Pick<Map<string,string>,'get'|'set'>;
  draftKey():string;
  recoveryPrefix(key:string):string;
  restoreDraft():void;
  count(id:string):number;
  historyEnds:Map<string,number>;
  conversationStarted:Set<string>;
  start(id:string,count:number):void;
  render():void;
  sendFlight(row:HTMLElement|undefined,origin:DOMRect|null,feed:HTMLElement):undefined|(()=>void);
};

export function composeAgent(host:Composer) {
  const {send,input,feed,drafts,historyEnds} = host;
  const {pending} = host;
  let cancel:undefined|(()=>void);

  function identify(text:string, context:Context) {
    const guide = host.guide(text,context.page);
    const review = host.localReview(context,text.trim());
    return guide ? '/guide' : review ? '/experience-review' : '/message';
  }

  function updateSendButton() {
    const {active} = host;
    const local = pending.get(active);
    const running = host.running?.sessionId === active ? host.running : null;
    const canStop = !!(active && (local || running?.sessionId === active));
    const action = canStop ? 'stop' : 'send';
    if (send.dataset.action !== action) {
      send.dataset.action = action;
      send.innerHTML = canStop ? host.stopGlyph : host.sendGlyph;
      send.setAttribute('aria-label', canStop ? '停止响应' : '发送');
    }
    if (canStop) {
      send.disabled = !!(local?.stopRequested || host.stopping.has(running?.id ?? local?.runId));
      return;
    }
    const context = host.resolved;
    send.disabled = host.processing(active) || host.creating || !context || input.disabled || !input.value.trim()
      || (!host.guide(input.value,context.page) && !host.localReview(context,input.value.trim()) && host.offline());
  }

  function beginTurn(id:string,text:string,fromInput:boolean,recoveryKey?:string) {
    if (host.active !== id || (fromInput && input.value !== text)) throw Error('当前对话或输入已变化。');
    const key = host.draftKey();
    const turn:PendingTurn = {
      id:crypto.randomUUID(),role:'user',text,count:host.count(id),key,fromInput,recoveryKey
    };
    const origin = fromInput ? input.getBoundingClientRect() : null;
    const following = !historyEnds.has(id) && feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 2;
    cancel?.();
    host.conversationStarted.add(id);
    input.placeholder = '';
    if (following) historyEnds.delete(id);
    host.start(id,turn.count);
    pending.set(id,turn);
    if (fromInput) {
      input.value = '';
      input.dispatchEvent(new Event('input'));
    }
    host.render();
    if (following) {
      feed.scrollTop = feed.scrollHeight;
      cancel = host.sendFlight(turn.row,origin,feed);
    }
    return turn;
  }

  function restoreTurn(turn?:PendingTurn) {
    if (!turn?.fromInput) return;
    if (!drafts.get(turn.key)) {
      drafts.set(turn.key,turn.text);
      if (host.draftKey() === turn.key && !input.value) host.restoreDraft();
    } else {
      // Do not replace text already typed while the earlier message was in flight.
      drafts.set(host.recoveryPrefix(turn.key) + turn.id,turn.text);
    }
  }

  return {identify,updateSendButton,beginTurn,restoreTurn,cancelFlight:()=>cancel?.()};
}
