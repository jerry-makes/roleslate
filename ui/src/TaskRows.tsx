import {titleMatches} from './TitleFlow';
import {Fragment, useCallback, useState} from 'react';
import {flushSync} from 'react-dom';
import type {AssistantSnapshot} from '../assistant-contract';
import type {HistoryItem} from './RunMetrics';
import {mountView} from './mount-rows';

export type Task = AssistantSnapshot['automations'][number] & {
  lastStatus?: string; accountId?:string; aiReady?: boolean; needsStructured?: boolean;
  requiresResume?: boolean; runBlocked?: boolean;
};
type TaskRow = {
  task: Task; plan: string; next: string; scope: [string,string][];
  running: boolean; blocked: boolean; last?: HistoryItem; started?: string;
};
export interface Table {
  rows: TaskRow[];
  expanded: Set<string>;
  names: Record<string,string>;
  titleParts(text: string): {text: string; match: boolean}[];
  overflow(button: HTMLButtonElement, label: HTMLElement): void;
  mutate(button: HTMLButtonElement, operation: () => Promise<unknown>): void;
  actions: {
    result(run: HistoryItem): void;
    configureAI(): void;
    edit(task: Task): void;
    run(task: Task): Promise<unknown>;
    remove(task: Task): Promise<unknown>;
    toggle(task: Task): Promise<unknown>;
  };
}

// Keep the normal click path: it owns the pending state, focus and save guard.
export function bindTaskButton(run: (button: HTMLButtonElement) => void) {
  return (button: HTMLButtonElement | null) => {
    if (button) button.onclick = () => run(button);
  };
}

function Scope({row: {scope,task,last}, open, actions}: {row: TaskRow;open: boolean;actions: Table['actions']}) {
  return <tr className="automation-detail-row"><td colSpan={6}>
    <div className="automation-row-reveal" id={'automation-scope-'+task.id}
      data-open={String(open)} inert={!open} aria-hidden={!open}>
      <div className="automation-reveal-clip"><div className="automation-scope-body">
        <section>
            <h3>读取范围</h3>
            {(last?.status??task.lastStatus)==='missed' && <p>{task.frequency==='once'
              ?'已错过预约时间，未自动联网。核对范围后可手动补查一次。'
              :task.aiModelId?'本次未执行，不会自动补跑或追扣费用。核对模型与范围后可运行一次。'
              :'本次未执行，后续计划不变。需要时可运行一次。'}</p>}
          {scope.length===1 && scope[0][0]==='读取范围' ? <p>{scope[0][1]}</p> :
            <dl>{scope.map(([label,value],i)=><Fragment key={i}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl>}
        </section>
        <section className="automation-ai-scope">
          <h3>AI 调用</h3>
          {task.aiModelId ? <>
            <p>{task.aiReady?'使用当前模型':task.needsStructured?'请先测试当前模型的结构化输出能力':'当前模型暂不可用'}</p>
            {task.requiresResume && <p>计划已暂停。核对当前连接后，打开任务开关以恢复后续计划。</p>}
            {!task.aiReady && <button type="button" className="secondary small"
              ref={bindTaskButton(()=>actions.configureAI())}>前往 AI 配置</button>}
          </> : <p>{task.type==='search_public_jobs'?'读取公开招聘目录，不调用 AI':'本地整理，不调用 AI'}</p>}
        </section>
        <p className="automation-scope-zone"><span>执行时区</span><span>{task.timeZoneMode==='system'?'跟随系统时区':task.timeZone}</span></p>
      </div></div>
    </div>
  </td></tr>;
}

async function togglePlan(button: HTMLButtonElement, task: Task, actions: Table['actions']) {
  function paint(value: boolean) {
    button.classList.toggle('on',value);
    button.setAttribute('aria-checked',String(value));
  }
  paint(!task.enabled);
  try {
    const saved=await actions.toggle(task);
    if(saved===false){paint(task.enabled);return false;}
    const transitions=button.getAnimations({subtree:true}).filter(animation=>animation instanceof CSSTransition);
    if(transitions.length)await Promise.race([
      Promise.allSettled(transitions.map(animation=>animation.finished)),new Promise(done=>setTimeout(done,280))
    ]);
    return saved;
  }catch(error){paint(task.enabled);throw error;}
}

function Plan({row,table}: {row: TaskRow; table: Table}) {
  const {task,last,running,blocked}=row;
  const {expanded,actions,names,overflow,mutate}=table;
  const [open,setOpen]=useState(()=>expanded.has(task.id));
  const title=useCallback((b: HTMLButtonElement|null)=>{
    if(!b)return;
    overflow(b,b.querySelector('span')!);
    b.onclick=()=>{
      const show=!expanded.has(task.id);
      if(show)expanded.add(task.id);else expanded.delete(task.id);
      flushSync(()=>setOpen(show));
    };
  },[task,overflow,expanded]);
  const status=last ? last.status : task.lastStatus;
  const badge=<span className="automation-status" data-status={status??'never'}>
    {(status==null?undefined:names[status])??status??'尚未运行'}
  </span>;
  const needsAI=!!task.aiModelId&&!task.aiReady;
  return <>
    <tr data-automation-id={task.id} data-expanded={String(open)}>
      <td className="automation-name-cell"><button type="button" ref={title}
        className="automation-title" data-automation-focus={'task:'+task.id}
        aria-controls={'automation-scope-'+task.id} aria-expanded={open}><span>{titleMatches(table.titleParts(task.title))}</span></button></td>
      <td data-label="执行计划"><span className="muted">{row.plan}</span></td>
      <td data-label="下次执行">{row.next}</td>
      <td data-label="最近结果">{last ? <><button type="button" className="automation-result-link"
        aria-label={'查看'+task.title+'的最近结果'} ref={bindTaskButton(()=>actions.result(last))}>
        {badge}</button><time>{row.started}</time></> : badge}</td>
      <td data-label="启用">
        <button type="button" role="switch" className={task.enabled?'switch on':'switch'}
          aria-label={task.title+'开关'} aria-checked={Boolean(task.enabled)}
          data-control-key={'automation:'+task.id+':enabled'} disabled={task.frequency==='once'&&!task.nextRunAt}
          ref={bindTaskButton(b=>mutate(b,()=>togglePlan(b,task,actions)))}/>
      </td>
      <td className="automation-task-actions"><div className="actions">
          {task.frequency==='once'&&status==='missed'&&task.lastStatus==='missed'&&!task.enabled&&!task.nextRunAt&&task.type==='search_public_jobs'&&!task.aiModelId&&
            <button type="button" className="small" disabled={blocked} ref={bindTaskButton(b=>mutate(b,()=>actions.run(task)))}>补查一次</button>}
          {task.frequency!=='once' && <>
          <button type="button" className="small" data-reserve-label="运行一次"
            disabled={blocked||needsAI} title={running?'':blocked?'已有任务正在运行':needsAI?'展开任务，前往 AI 配置检查当前模型':''}
            ref={bindTaskButton(b=>mutate(b,()=>actions.run(task)))}>{running?'运行中':'运行一次'}</button>
          <button type="button" className="small" ref={bindTaskButton(()=>actions.edit(task))}>编辑任务</button>
        </>}
        <button type="button" className="small danger" disabled={running} title={running?'先停止任务再删除':undefined}
          ref={bindTaskButton(b=>mutate(b,()=>actions.remove(task)))}>删除任务</button>
      </div></td>
    </tr>
    <Scope row={row} open={open} actions={actions}/>
  </>;
}

const filters = [['all','全部'],['enabled','已启用'],['paused','已暂停']] as const;
type Filter = typeof filters[number][0];
interface TaskList extends Omit<Table,'rows'> {
  filter: string;
  query: string;
  tasks: Task[];
  taskNames: Record<string,string>;
  row(task: Task): TaskRow;
  select(filter: Filter): void;
  search(query: string): void;
  empty(): void;
}

function includesTask(filter:string,task:Task) {
  return filter==='all'||(filter==='enabled'?task.enabled:!task.enabled);
}

function Toolbar({list}: {list: TaskList}) {
  // The native controller restores selection and focus immediately on each
  // render. Set the live value without writing an initial value attribute.
  function init(input: HTMLInputElement|null) {
    if (!input) return;
    input.value=list.query;
    input.oninput=()=>list.search(input.value);
  }
  return <div className="automation-toolbar">
    <div className="automation-filters" aria-label="任务状态筛选">
      {filters.map(([key,label])=><button key={key} type="button" className="small automation-filter"
        data-automation-focus={'filter:'+key} aria-pressed={key===list.filter} ref={bindTaskButton(()=>list.select(key))}>
        {label}<span className="automation-filter-count">{list.tasks.filter(task=>includesTask(key,task)).length}</span>
      </button>)}
    </div>
    <input type="search" placeholder="搜索任务" aria-label="搜索任务" data-automation-focus="query" ref={init}/>
  </div>;
}

export function mountTaskList(host:HTMLElement,list:TaskList) {
  const needle=list.query.trim().toLowerCase();
  const rows=list.tasks.filter(task=>includesTask(list.filter,task)&&
    [task.title,list.taskNames[task.type]].some(value=>value?.toLowerCase().includes(needle))).map(list.row);
  const table:Table={...list,rows};
  const release=mountView(host,<>
    <Toolbar list={list}/>
    {!!rows.length&&<div className="automation-table-panel">
      <table className="automation-task-table" aria-label="自动化任务">
        <thead><tr>{['任务','执行计划','下次执行','最近结果','启用','操作'].map(name=>
          <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{rows.map(row=><Plan key={row.task.id} table={table} row={row}/>)}</tbody>
      </table>
    </div>}
  </>);
  if (!rows.length) list.empty();
  return release;
}
