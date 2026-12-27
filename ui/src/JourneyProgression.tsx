import type {FlowStage, JourneyEvent} from './journey-contract';
import type {EditorState} from './JourneyWrite';
import {mountView} from './mount-rows';

type Decision = EditorState['decisions'][number];
interface Progress {
  stages: FlowStage[];
  current: string | null;
  view: FlowStage;
  status: {label: string; state: string};
  applicationStatus?: string;
  blocked?: FlowStage | null;
  previousId?: string | null;
  result?: JourneyEvent | null;
  response: string;
  decisions: Decision[];
  decide(action: string, target?: string): void;
  retreat(): void;
  undoDecision(item: Decision): void;
}

function Action({label, style, run}: {label: string; style?: string; run(): void}) {
  return <button type="button" className={style ? 'secondary ' + style : 'secondary'}
    ref={button => { if (button) button.onclick = run; }}>{label}</button>;
}

function Summary({label, text, outcome, prompt}: {
  label: string; text: string; outcome: string; prompt?: boolean;
}) {
  const className = prompt ? 'journey-prompt' : 'journey-result-value';
  return <div className="journey-action-summary">
    <small className="journey-action-label">{label}</small>
    <p className={outcome === 'not_entered' ? className + ' journey-blocked-summary' : className}>{text}</p>
  </div>;
}

function past(view: FlowStage) {
  const labels: Partial<Record<FlowStage['state'], string>> = {
    failed: view.label + '未通过', not_entered: '未进入' + view.label, skipped: '已跳过',
    declined: '未接受 Offer', passed: '已完成', visited: '已记录', unrecorded: '未记录'
  };
  return labels[view.state] ?? '未记录';
}

function jumpAllowed({applicationStatus, status, blocked, stages, current, view}: Progress) {
  const from = stages.findIndex(item => item.id === current);
  const to = stages.findIndex(item => item.id === view.id);
  return applicationStatus !== 'closed' && status.state !== 'failed' && !blocked && to > from + 1
    && stages.slice(from + 1, to).every(item => ['assessment', 'interview'].includes(item.type));
}

function promptFor(stage: FlowStage, next: FlowStage) {
  switch (stage.type) {
    case 'following': return ['是否准备投递？', '开始准备投递'];
    case 'preparing': return ['是否已完成投递？', '记录已投递'];
    case 'offer': return ['是否接受 Offer？', '接受 Offer'];
    default: return ['是否进入' + next.label + '？', '进入' + next.label];
  }
}

function renderCurrent(p: Progress, outcome: string) {
  const {applicationStatus, status, current, view, stages, blocked, result, previousId,
    decisions, decide, undoDecision, response, retreat} = p;
  const previous = stages.find(n => n.id === previousId);
  const next = stages[stages.findIndex(n => n.id === current) + 1];
  const closed = applicationStatus === 'closed';
  const failed = view.state === 'failed';
  const [prompt, advance] = closed || failed || blocked ? [] : promptFor(view, next);
  const round = ['assessment', 'interview'].includes(view.type);
  const entering = view.type === 'applied' && ['assessment', 'interview'].includes(next?.type);
  const pendingResult = result && decisions.findLast(d => d.stageId === current &&
    ['fail','accept','decline'].includes(d.action));
  const pendingBlock = blocked && decisions.findLast(d => d.stageId === current &&
    d.action === 'not_entered' && d.targetId === blocked.id);
  const actionLabel = result?.metadata?.outcome === 'accepted' ? '撤销接受 Offer' :
    result?.metadata?.outcome === 'declined' ? '撤销不接受 Offer' : '撤销未通过';
  const decline = !!advance && view.type === 'offer';
  const reject = !closed && !failed && (round || (!blocked && view.type === 'applied'));
  return <>
    {closed ? <Summary label="跟进结果" text={status.label} outcome={outcome}/> :
      failed ? <Summary label="本轮结果" text={view.label+'未通过'} outcome={outcome}/> :
      blocked ? <Summary label="阶段状态" text={'未进入'+blocked.label} outcome={outcome}/> :
      <Summary label="阶段推进" text={prompt} outcome={outcome} prompt/>}
    {!closed && failed && blocked && <p className="journey-following-status">{'后续阶段：未进入'+blocked.label}</p>}
    {advance && <div className="actions journey-answer">
      <Action label={advance} style="primary" run={() => decide(view.type === 'offer' ? 'accept' : 'advance')}/>
    </div>}
    {(decline || reject || result || blocked || previous) && <div className="journey-retreat">
      {decline && <Action label="不接受 Offer" style="journey-result-action" run={() => decide('decline')}/>}
      {reject && <Action label={entering ? '未进入'+next.label : view.label+'未通过'} style="journey-fail"
        run={() => blocked ? decide('fail') : decide(entering ? 'not_entered' : 'fail', entering ? next.id : undefined)}/>}
      {result && <Action label={actionLabel} style="journey-undo-result"
        run={() => pendingResult ? undoDecision(pendingResult) : decide('cancel_result', result.id)}/>}
      {blocked && <Action label="撤销未进入" style="journey-undo-blocked"
        run={() => pendingBlock ? undoDecision(pendingBlock) : decide('cancel_not_entered', blocked.id)}/>}
      {previous && <Action label={'退回'+previous.label} run={retreat}/>}
    </div>}
    <p className="journey-response" data-answer-response="" role="status">{response}</p>
  </>;
}

// Navigation and saving stay in the host. Rendering a different stage never
// requests a write, including a read-only jump back to the current stage.
export function mountProgression(root: HTMLElement, p: Progress) {
  const {applicationStatus, current, view, status, blocked, decide} = p;
  const closed = applicationStatus === 'closed';
  const here = view.id === current;
  const outcome = !current ? 'unknown' : !here ? view.state : closed ? status.state :
    view.state === 'failed' ? 'failed' : blocked ? 'not_entered' : 'current';
  root.toggleAttribute('data-stage-summary', !current || !here || (!!blocked && !closed && view.state !== 'failed'));
  root.dataset.outcome = outcome;
  if (!current) return mountView(root, <>
    <Summary label="阶段状态" text="当前轮次尚未确认" outcome={outcome}/>
    {view.type === applicationStatus && <div className="actions journey-answer">
      <Action label="确认当前轮次" run={() => decide('identify')}/>
    </div>}
  </>);
  if (!here) return mountView(root, <>
    <Summary label="阶段状态" text={past(view)} outcome={outcome}/>
    {jumpAllowed(p) && <>
      <p className="journey-prompt">{'是否已进入'+view.label+'？'}</p>
      <p className="journey-response">中间未经历的阶段将标为已跳过。</p>
      <div className="actions journey-answer"><Action label={'进入'+view.label}
        style="primary" run={() => decide('advance_to',view.id)}/></div>
    </>}
  </>);
  return mountView(root, renderCurrent(p, outcome));
}
