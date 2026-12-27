import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

import {counters,type Operation,type Account} from './MailSyncState';

interface Progress {
  entry: Operation;
  name: string;
  account?: Account;
  stages: Record<string,string>;
  isPending: boolean;
  pollError: boolean;
  formatTime(duration: number): string;
}
interface Actions {
  halt(button: HTMLButtonElement): void;
  retry(): void;
  check(): void;
  remove(): void;
}
function stageLabel({entry,account,stages,pollError,isPending}: Progress) {
  const {live,kind,status}=entry;
  const activeKind=live?.kind??kind;
  const verb=activeKind==='connection'?'连接测试':activeKind==='body'?'读取正文':'同步邮件';
  if(pollError&&isPending)return '暂时无法更新进度，正在重试。';
  if(entry.stopping||live?.stopping)return '正在停止，等待已开始的保存完成…';
  if(live)return stages[live.stage]??verb+'进行中…';
  switch(status){
    case 'starting':return '正在请求同步…';
    case 'accepted':return '已开始，正在读取同步进度…';
    case 'unknown':return '请求结果尚未确认，正在核对进度…';
    case 'finished':return verb+'已结束，请查看处理结果。';
    case 'completed':return account?.hasMore&&kind!=='body'&&kind!=='connection'?'还有邮件未同步':'同步完成';
    case 'cancelled':return '同步已停止';
    case 'partial':return '同步部分完成';
    default:return '同步未完成';
  }
}

// Keep past measurements when the meter or clock is hidden, as on an in-place retry.
interface Measurements {
  time?: string;
  duration?: string;
  total?: number;
  processed?: number;
}
function measure({entry,isPending,formatTime}: Progress, value: Measurements) {
  const {live,result}=entry, total=live?.total;
  const meter=live?.kind==='sync'&&total!==undefined&&Number.isSafeInteger(total)&&total>0;
  if(meter){
    value.total=total;
    value.processed=Math.min(total,live.processed??0);
  }
  const started=Date.parse(live?.startedAt??result?.startedAt??entry.startedAt??'');
  const finished=Date.parse(result?.finishedAt??entry.finishedAt??'');
  const duration=(isPending?Date.now():finished)-started;
  const clock=Number.isFinite(duration);
  if(clock){
    value.time=formatTime(duration);
    value.duration='PT'+Math.floor(Math.max(0,duration)/1000)+'S';
  }
  return {...value,meter,clock};
}

function SyncCard({data,actions,metrics}: {
  data:Progress; actions:Actions; metrics:ReturnType<typeof measure>;
}) {
  const {name,entry,isPending,pollError,account}=data;
  const {live,kind,status,error}=entry;
  const counts=live??entry.result;
  const note=live?.kind==='sync'?
    (Number.isSafeInteger(live.total)?'本次待处理 '+live.total+' 封':'本次总数尚待服务器返回')+
    (live.source?'（'+live.source+'）':''):status==='cancelled'?'已读取的邮件保留。':'';
  const retry=!isPending&&account?.authorized&&account.lastStatus!=='reauthorize'&&
    live?.kind!=='body'&&kind!=='body'&&kind!=='connection';
  return <>
    <strong>{name}</strong>
    <div className="task-card-status-line">
      <p className="task-progress-stage mail-sync-stage" role="status">{stageLabel(data)}</p>
      <span className="task-card-clock" role="timer" aria-label="同步用时" hidden={!metrics.clock}>
        <span>同步用时</span><time dateTime={metrics.duration}>{metrics.time}</time>
      </span>
    </div>
    <progress aria-label="已处理邮件" hidden={!metrics.meter} max={metrics.total} value={metrics.processed}/>
    <dl className="task-progress-stats" hidden={!counts||!!live&&live.kind!=='sync'}>
      {counters.map(([key,label])=><div key={key}><dt>{label}</dt>
        <dd>{Number.isSafeInteger(counts?.[key])?counts![key]+' 封':'—'}</dd>
      </div>)}
    </dl>
    <p className="mail-sync-note task-progress-note" hidden={!note}>{note}</p>
    <p className="mail-sync-error" hidden={!error}>{error??''}</p>
    <footer className="mail-sync-actions task-progress-actions">
      <button type="button" className="secondary mail-sync-stop" hidden={!live}
        disabled={entry.stopping||!!live?.stopping} ref={b=>{if(b)b.onclick=()=>actions.halt(b);}}>
        {live?.kind==='body'?'停止读取':live?.kind==='connection'?'停止连接测试':'停止同步'}
      </button>
      <button type="button" className="secondary" hidden={!retry} ref={b=>{if(b)b.onclick=actions.retry;}}>
        {status==='partial'||status==='cancelled'||account?.hasMore?'继续同步':'重新同步'}
      </button>
      <button type="button" className="secondary" hidden={status!=='unknown'&&!pollError}
        ref={b=>{if(b)b.onclick=actions.check;}}>刷新进度</button>
      <button type="button" className="secondary mail-sync-remove" title="只移除本次显示记录"
        hidden={isPending} ref={b=>{if(b)b.onclick=actions.remove;}}>移除记录</button>
    </footer>
  </>;
}

export function createMailOperation(box:HTMLElement, actions: Actions){
  const root=createRoot(box), last:Measurements={};
  return {
    render(data:Progress){
      const metrics=measure(data,last);
      flushSync(()=>root.render(<SyncCard data={data} actions={actions} metrics={metrics}/>));
      return box.querySelector<HTMLElement>('.mail-sync-stage')!;
    },
    dispose(){root.unmount();}
  };
}
