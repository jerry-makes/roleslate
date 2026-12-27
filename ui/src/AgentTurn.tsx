import {mountView} from './mount-rows';

import type {Session,Context,sessionContext,sessionDisplayNames,compareSessionHistory,agentScope}
  from '../../app/public/agent-scenes.mjs';

type ScenePolicy = {sessionContext:typeof sessionContext; sessionDisplayNames:typeof sessionDisplayNames;
  compareSessionHistory:typeof compareSessionHistory; agentScope:typeof agentScope};
type Navigation = Pick<typeof import('../../app/public/agent-navigation.mjs'),
  'workbenchAgentRoute'|'assistantDestination'>;
type Destination = {href?:unknown; label?:string};
type EventMessage = {text:string; tool?:string; links?:Destination[]};

function sessionChoices(select:HTMLSelectElement, sessions:Session[], context:Context|null, selected:string|null,
                        docked:boolean, policy:ScenePolicy) {
  const {sessionContext,sessionDisplayNames,compareSessionHistory,agentScope}=policy;
  const groups:[string,(session:Session)=>boolean][]=[
    ['当前对象',s=>agentScope(sessionContext(s))===agentScope(context)],
    ['本页其他对话',s=>sessionContext(s)?.page===location.pathname&&agentScope(sessionContext(s))!==agentScope(context)],
    ['其他历史',s=>sessionContext(s)?.page!==location.pathname]
  ];
  const names=sessionDisplayNames(sessions);
  const dispose = mountView(select,<>
    {!docked && <option value="">选择历史对话</option>}
    {groups.map(([label,match])=>{
      const rows=sessions.filter(match).sort(compareSessionHistory);
      return rows.length ? <optgroup label={label} key={label}>
        {rows.map((s,index)=><option key={index} value={s.id}>{names.get(s.id)}</option>)}
      </optgroup> : null;
    })}
  </>);
  // Retain native select behavior for a missing or deleted session ID.
  select.value=selected??'';
  return dispose;
}

function destination(value:Destination|null, navigation:Navigation, shown?:Set<string>) {
  const route=navigation.workbenchAgentRoute(value?.href);
  if(!route)return;
  const absolute=new URL(route,location.origin).href;
  if(shown?.has(absolute))return;
  shown?.add(absolute);
  return {href:navigation.assistantDestination(route),label:value?.label??'查看记录'};
}

const queryLabels:Record<string,string>={search_jobs:'查询本地岗位',read_job:'读取岗位详情',compare_jobs:'比较岗位',read_profile:'查询经历与技能',query_progress:'查询求职进度',query_calendar:'查询日程'};

function eventBody(host:HTMLElement, message:EventMessage, navigation:Navigation) {
  const {tool,text,links}=message;
  const label=tool && text.startsWith('已查询：') ? queryLabels[tool]??text.slice(4).split(/[。；]/u)[0] : text;
  return mountView(host,<>{tool?<span>{label}</span>:text}
    {links?.map((link,index)=>{
      const target=destination(link,navigation);
      return target ? <a key={index} className="workbench-text-link" data-link-kind="internal"
        href={target.href}>{target.label}</a> : null;
    })}
  </>);
}

interface Schedule {
  text: string;
  readPrefix?: string;
  scheduleId: string;
}

function Approval({plan, decide}: {plan: Schedule; decide(accept:boolean): Promise<void>}) {
  const lines = plan.text.slice(plan.readPrefix?.length ?? 0).split(/\n\n/);
  return <>
    {lines.map((line,index)=><p key={index}>{line}</p>)}
    <div className="actions">
      <button type="button" className="secondary" ref={button=>{
        if (button) button.onclick=()=>decide(false);
      }}>取消</button>
      <button type="button" className="primary" ref={button=>{
        if (button) button.onclick=()=>decide(true);
      }}>添加日程</button>
    </div>
  </>;
}

interface DecisionHost {
  readonly active:string|null;
  readonly sessionId:string;
  submitting:Set<string>;
  processing(id:string):boolean;
  sync():void;
  submit(input:import('../../app/agent-schedule.mjs').Decision):Promise<unknown>;
  failed(message:string):void;
  refresh():Promise<void>;
}

function approval(host:HTMLElement, plan:Schedule, actions:DecisionHost) {
  const dispose = mountView(host,<Approval plan={plan} decide={decide}/>);
  const cancel = host.querySelector<HTMLButtonElement>('.secondary')!;
  const save = host.querySelector<HTMLButtonElement>('.primary')!;

  async function decide(accept:boolean) {
    const {sessionId} = actions;
    if (actions.active!==sessionId || cancel.disabled || save.disabled || actions.processing(sessionId)) return;
    actions.submitting.add(sessionId);
    actions.sync();
    cancel.disabled=save.disabled=true;
    try {
      await actions.submit({sessionId,id:plan.scheduleId,accept});
    } catch {
      if (actions.active===sessionId) actions.failed('这条日程未能确认，请核对最新记录。');
    } finally {
      actions.submitting.delete(sessionId);
      await actions.refresh();
    }
  }
  return dispose;
}

export const turnView = {
  // Plain user text and receipts must never be interpreted as markup.
  plain(host:HTMLElement, message:{role:string; text:string}) {
    const whiteSpace = message.role==='assistant' ? 'pre-line' : 'pre-wrap';
    return mountView(host,<p style={{whiteSpace}}>{message.text}</p>);
  },
  approval, eventBody, destination, sessionChoices
};
