import {FactsList, type Facts} from './ServiceFacts';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {mountView} from './mount-rows';

const labels = {chat:'文本响应', structured:'结构化输出', tools:'工具调用'};
const badges = {verified:'通过', failed:'未通过', stopped:'已停止', untested:'未测试'};
const network: Record<string,string> = {
  timeout:'连接超时，请检查网络及代理是否可用。',
  dns:'无法解析服务地址，请检查网络或 DNS。',
  tls:'安全连接校验失败，请检查证书或代理配置；不要关闭证书验证。',
  proxy:'代理连接失败，请检查现有代理是否运行。',
  connection:'网络连接中断或被拒绝，请检查网络及代理。',
  unknown:'请求未取得可用响应，未保存原始错误内容。请检查网络及代理后重试。'
};

type Step = keyof typeof labels;
type Receipt = {
  error?: string;
  status?: string;
  testCapability?: Step;
  totalTokens?: number | null;
  diagnostic?: {kind?:string; reason?:string; httpStatus?:number; code?:string; parameter?:string};
};
export type Check = Receipt & {capabilities: string[]; failedCapability?: Step};
type ErrorText = (value:{message: string}) => string;

function explanation({error, diagnostic:d}: Receipt) {
  if (d?.kind === 'network') return network[d.reason ?? ''] ?? '网络请求失败。';
  if (!d) return error === 'ai_tools_protocol_required' || error === 'ai_effort_unsupported'
    ? '此步骤在发出请求前停止。' : '此记录未保存服务商错误详情，无法确定具体原因。';
  if (d.reason === 'thinking_tool_choice') return '服务商反馈强制工具调用与思考模式冲突，需核对工具参数的兼容性。';
  if (d.reason === 'tool_schema') return '服务商未接受工具参数结构，需检查产品与接口的兼容性。';
  if (error === 'ai_provider_failed') return '请求可能受接口兼容性、模型权限或服务状态影响；此结果不能判定配置填写错误。';
}

function Diagnostics({record, step}: {record: Receipt; step?: Step}) {
  const d = record.diagnostic;
  const values: Facts = [];
  if (step && labels[step]) values.push(['测试步骤',labels[step]]);
  if (Number.isInteger(d?.httpStatus)) values.push(['HTTP 状态',String(d?.httpStatus)]);
  if (d?.code) values.push(['错误代码',d.code]);
  if (d?.parameter) values.push(['相关参数',d.parameter]);
  const message = explanation(record);
  return <details className="ai-config-help ai-config-diagnostic">
    <summary>错误详情</summary>
    {!!values.length && <FactsList values={values}/>}
    {message && <p>{message}</p>}
  </details>;
}

export function mountUsageDetails(host: HTMLElement, values: Facts, record: Receipt, errorText: ErrorText) {
  return mountView(host, <>
    <FactsList values={values}/>
    {!!record.error && <p className="ai-config-note">{errorText(Error(record.error))}</p>}
    {!!record.error && record.status === 'failed' && <Diagnostics record={record} step={record.testCapability}/>}
    {!Number.isSafeInteger(record.totalTokens) && <p className="ai-config-note">服务商未返回完整用量，无法据此推算费用。</p>}
  </>);
}

export function capabilityLabel(record?: Partial<Check>, local=false) {
  const passed = record?.capabilities ?? [];
  const verified = Object.keys(labels).every(key => passed.includes(key));
  const label = record?.status === 'unavailable' ? '连接不可用'
    : record?.error === 'ai_cancelled' ? '测试已停止'
    : record?.error || record?.failedCapability ? '能力测试未通过'
    : verified ? '能力已验证' : passed.length ? '部分能力已验证' : '能力未测试';
  return (local ? '本机模拟 · ' : '') + label;
}

function results(record: Check, errorText: ErrorText) {
  const step = record.failedCapability && labels[record.failedCapability];
  return <>
    <dl className="ai-probe-results">
      {Object.entries(labels).map(([key,label]) => {
        const state = record.capabilities.includes(key) ? 'verified' : record.error === 'ai_cancelled' ? 'stopped'
          : key === record.failedCapability ? 'failed' : 'untested';
        return <div key={key} data-capability={key}>
          <dt>{label}</dt><dd className="ai-config-badge" data-status={state}>{badges[state]}</dd>
        </div>;
      })}
    </dl>
    {!!record.error && <>
      <p className="ai-config-inline-error">{step && record.error === 'ai_provider_failed'
        ? '服务商未接受'+step+'测试请求。' : errorText({message:record.error})}</p>
      <Diagnostics record={record} step={record.failedCapability}/>
    </>}
  </>;
}

type Options = {values:Facts; persistTest:boolean; local:boolean; errorText: ErrorText};
type Phase = {type:'ready'|'running'} | {type:'result'; record:Check} | {type:'error'; message:string};

// No connection credentials or request logic enter the view. The caller
// retains the revision checks, cancellation signal and matching owner.
export function mountProbe(host: HTMLElement, {values, persistTest, local, errorText}: Options) {
  const root = createRoot(host);
  const copy = '依次检查文本响应、结构化输出和工具调用。只发送固定测试内容，不发送个人资料。' +
    (persistTest ? '' : '本次测试不会保存或切换模型。') + (local ? '本机模拟不计费。' : '手动测试可能计入服务商用量。');
  function render(phase: Phase) {
    const content = phase.type === 'result' ? results(phase.record, errorText)
      : phase.type === 'running' ? '正在测试…'
      : phase.type === 'error' ? <p className="ai-config-inline-error">{'测试未完成。'+phase.message}</p> : null;
    flushSync(() => root.render(<>
      <FactsList values={values}/>
      <p className="ai-setup-test-copy">{copy}</p>
      <div role="status">{content}</div>
    </>));
  }
  render({type:'ready'});
  return {render, release: () => root.unmount()};
}
