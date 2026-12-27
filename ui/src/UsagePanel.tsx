import type {PublicAccount,Configuration} from './configuration-contract';
import {createRef, type RefObject} from 'react';
import {mountView} from './mount-rows';
import {UsageSummary, renderUsagePage, labels, type Receipt, type Totals} from './UsageLedger';
import {mountUsageDetails} from './CapabilityReport';
import type {Facts} from './ServiceFacts';

interface RecordEntry extends Receipt {
  configurationId?:string;
  selectionTest?:boolean;
  legacyModelId?:string;
  requestedModelId?:string;
  reasoningEffort?:string;
  error?:string;
}
type Item = PublicAccount;
type Directory = Pick<Configuration,'models'|'connections'|'features'>;
type Response = {records:RecordEntry[];summary:Totals};
type Filters = Record<'connection'|'model'|'status'|'day',string>;
type Focus = HTMLButtonElement | HTMLSelectElement;
type Options = [string,string][];
type Retry = () => Promise<void>;
interface Session {
  active():boolean;
  source():Directory;
  title(connection:Item):string;
  effort(value?:string):string;
  read(query:URLSearchParams):Promise<[Response,unknown]>;
  begin(host:HTMLElement, options:{label:string;retain:boolean}):()=>void;
  showFailure(error:unknown,host:HTMLElement,retry:Retry):void;
  message(error:unknown):string;
  notify(text:string,options:{error:true;retry:Retry}):void;
  empty(host:HTMLElement,options:{title:string;icon:'search';compact:true}):void;
  pager(port:HTMLElement,nav:HTMLElement,options:{refocus:boolean}):void;
  open():{fields:HTMLElement;releaseAfterExit(dispose:()=>void):void;open():void};
}

function number(value:number|null) {
  return value !== null && Number.isSafeInteger(value) ? value.toLocaleString() : '未知';
}
const fallback:Record<string,string> = {test:'能力测试',sourceSearch:'AI 搜索来源'};
function feature(session:Session,id:string) {
  return session.source().features[id] ?? fallback[id] ?? id;
}

function detail(session:Session, row:RecordEntry) {
  const dialog = session.open();
  const values:Facts = [['用途',feature(session,row.feature)],['模型',row.modelId ?? '']];
  if (row.selectionTest) {
    const {connections,models} = session.source();
    values.push(['测试选择',row.requestedModelId+' · '+session.effort(row.reasoningEffort)],
      ['服务连接',connections?.find(c=>c.id===row.connectionId)?.name ??
        models.find(m=>m.id===row.legacyModelId)?.name ?? row.provider]);
  }
  values.push(['时间',new Date(row.time).toLocaleString()],['结果',labels[row.status]],
    ['输入 Token',number(row.inputTokens)],['输出 Token',number(row.outputTokens)],['总 Token',number(row.totalTokens)]);
  dialog.releaseAfterExit(mountUsageDetails(dialog.fields,values,row,session.message));
  dialog.open();
}

// Selection tests and deleted connections must not share the current model's key.
function modelIndex(session:Session, records:RecordEntry[], filters:Filters, connection:string) {
  const {models} = session.source();
  const declared = new Map(models.map(m=>[m.id,m]));
  const key = (row:RecordEntry) => {
    if (row.selectionTest) return JSON.stringify(['test',row.connectionId ?? row.legacyModelId,
      row.requestedModelId,row.reasoningEffort]);
    const model = row.configurationId === undefined ? undefined : declared.get(row.configurationId);
    if (model && model.modelId===row.modelId && (!row.connectionId || row.connectionId===model.connectionId)) {
      return model.id;
    }
    return JSON.stringify([row.connectionId ?? null,row.configurationId ?? null,row.modelId]);
  };
  const choices:Options = [['','全部模型']];
  for (const model of models) {
    if (!connection || model.connectionId===connection) choices.push([model.id,model.name]);
  }
  const known = new Set(choices.map(([id])=>id));
  for (const row of records) {
    const id = key(row);
    if (!row.modelId || known.has(id)) continue;
    known.add(id);
    choices.push([id,row.selectionTest
      ? row.requestedModelId+'（测试 · '+session.effort(row.reasoningEffort)+'）'
      : row.modelId+'（已删除）']);
  }
  if (!known.has(filters.model)) filters.model = '';
  return {choices,key};
}

type Select = RefObject<HTMLSelectElement|null>;
function Filter({label,field,choices,control}:{label:string;field:keyof Filters;choices:Options;control:Select}) {
  return <label className="ai-config-field">
    <span>{label}</span>
    <select name={field} ref={control}>
      {choices.map(([id,name],i)=><option key={i} value={id}>{name}</option>)}
    </select>
  </label>;
}

const days:Options = [['','全部日期'],['today','今天'],['yesterday','昨天']];
const statuses:Options = [['','全部结果'],['success',labels.success],['failed',labels.failed],['cancelled',labels.cancelled]];

function mountUsage(host:HTMLElement, session:Session, filters:Filters, zone:string, response:Response,
  request:(focus:Focus)=>Promise<void>) {
  const {records,summary} = response;
  const dayFormat = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const day = (value:string) => dayFormat.format(new Date(value));
  const connections:Options = [['','全部连接']];
  for (const c of session.source().connections ?? []) connections.push([c.id,session.title(c)]);
  const index = modelIndex(session,records,filters,host.dataset.connection!);
  const fields = {
    connection:createRef<HTMLSelectElement>(), model:createRef<HTMLSelectElement>(),
    day:createRef<HTMLSelectElement>(), status:createRef<HTMLSelectElement>(),
  };
  const list = createRef<HTMLDivElement>();
  const counter = createRef<HTMLSpanElement>();
  const refresh = createRef<HTMLButtonElement>();
  const unmount = mountView(host,<>
    <div className="ai-config-metrics"><UsageSummary totals={summary} format={number}/></div>
    <div className="ai-config-usage-layout">
      <section className="ai-config-panel">
        <header className="ai-config-section-head">
          <h2>调用记录</h2>
          <span ref={counter} className="ai-config-usage-count"/>
          <div className="ai-config-actions">
            <button type="button" className="secondary small" ref={refresh}>刷新</button>
          </div>
        </header>
        <div className="ai-config-usage-filters">
          <Filter label="服务连接" field="connection" choices={connections} control={fields.connection}/>
          <Filter label="模型" field="model" choices={index.choices} control={fields.model}/>
          <Filter label="日期" field="day" choices={days} control={fields.day}/>
          <Filter label="结果" field="status" choices={statuses} control={fields.status}/>
        </div>
        <div className="ai-config-ledger" ref={list}/>
      </section>
    </div>
  </>);
  // The shared selector takes ownership of the native select wrapper. Keep
  // these hosts stable and replace only the results on local filter changes.
  const button = refresh.current!, scope = fields.connection.current!;
  const model = fields.model.current!, period = fields.day.current!, status = fields.status.current!;
  const results = list.current!, count = counter.current!;
  button.onclick = () => void request(button);
  scope.value = filters.connection;
  scope.onchange = () => {
    filters.connection = scope.value;
    scope.value = host.dataset.connection!;
    void request(scope);
  };
  let page = 0;
  const size = 50;
  let releasePage:(()=>void)|undefined;
  function render(refocus=false) {
    const rows = records.filter(r=>(!model.value||index.key(r)===model.value) &&
      (!status.value||r.status===status.value) &&
      (!period.value||day(r.time)===(period.value==='today'?summary.today:summary.yesterday))).reverse();
    releasePage?.();
    releasePage = undefined;
    results.replaceChildren();
    count.textContent = rows.length+' 条';
    if (!rows.length) {
      session.empty(results,{title:'没有符合条件的调用记录',icon:'search',compact:true});
      return;
    }
    const port = document.createElement('div');
    port.className = 'ai-usage-scroll';
    results.append(port);
    port.tabIndex = 0;
    port.role = 'region';
    port.setAttribute('aria-label','调用记录明细');
    releasePage = renderUsagePage(port,{
      rows,page,size,format:number,label:id=>feature(session,id),detail:row=>detail(session,row),
      move(direction) { page += direction==='next' ? 1 : -1; render(true); },
    });
    if (rows.length<=size) return;
    port.classList.add('is-paged');
    session.pager(port,port.querySelector<HTMLElement>('.ai-usage-pagination')!,{refocus});
  }
  for (const key of ['model','day','status'] as const) {
    const select = fields[key].current!;
    select.value = filters[key];
    select.onchange = () => { filters[key] = select.value; page = 0; render(); };
  }
  render();
  return {
    refocus(from:Focus) {
      const target = from.name==='connection'
        ? (scope.closest('.v3-select')?.querySelector<HTMLElement>('.v3-select-trigger') ?? scope) : button;
      target.focus({preventScroll:true});
    },
    release() { releasePage?.(); unmount(); },
  };
}

export function createUsageController(host:HTMLElement, session:Session) {
  const filters:Filters = {connection:'',model:'',day:'',status:''};
  let ticket = 0;
  let mounted:ReturnType<typeof mountUsage>|undefined;
  function clear() {
    mounted?.release();
    mounted = undefined;
    host.replaceChildren();
  }
  async function read(focusFrom?:Focus,entering=false):Promise<void> {
    const active = ++ticket;
    const connection = filters.connection;
    const retained = !!host.querySelector('.ai-config-usage-layout');
    const finish = entering ? () => {} : session.begin(host,{label:'正在读取用量',retain:retained});
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const query = new URLSearchParams({ledger:'',zone});
      if (connection) query.set('connectionId',connection);
      const [result] = await session.read(query);
      if (active!==ticket || !session.active()) return;
      const focus = focusFrom?.isConnected && (document.activeElement===focusFrom ||
        focusFrom.closest('.v3-select')?.contains(document.activeElement));
      clear();
      host.dataset.connection = connection;
      const view = mountUsage(host,session,filters,zone,result,read);
      mounted = view;
      if (focus) queueMicrotask(()=>{
        if (active===ticket && host.isConnected && session.active()) view.refocus(focusFrom);
      });
    } catch (error) {
      if (active!==ticket) return;
      if (retained && host.querySelector('.ai-config-usage-layout')) {
        filters.connection = host.dataset.connection || '';
        session.notify(session.message(error)+' 当前记录尚未更新。',{
          error:true, retry:()=>{ filters.connection = connection; return read(); },
        });
      } else {
        clear();
        session.showFailure(error,host,()=>read());
      }
    } finally {
      finish();
    }
  }
  return {
    read,
    leave() { ticket++; host.removeAttribute('aria-busy'); },
    forget(id:string) {
      if (filters.connection===id) {
        filters.connection = '';
        filters.model = '';
      }
    },
  };
}
