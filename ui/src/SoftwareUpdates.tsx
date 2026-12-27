import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import type {UpdateState} from '../update-contract';
import {Notes} from './ReleaseReader';
import type {Release,Change} from './ReleaseReader';
import {Row} from './SettingsControls';

export const activePhases = new Set(['checking','downloading','installing']);
export const availablePhases = new Set(['available','downloading','ready','installing','simulated']);
const actions: Record<string,string> = {
  loading:'检查更新', checking:'正在检查', downloading:'正在下载', installing:'正在安装',
  available:'更新新版本', ready:'安装并重启', offline:'重试检查', untrusted:'重试检查', download_failed:'重试检查',
};
const messages: Record<string,string> = {
  current:'当前已是最新版本。',
  installing:'正在关闭工作台并安装更新…',
  offline:'更新服务暂不可用，请重试。',
  untrusted:'更新校验失败，未安装。',
  download_failed:'更新未下载完成，请检查连接及 D 盘空间后重试。',
};

interface Host {
  desktop: boolean;
  preference: boolean;
  run(): void;
  toggle(): void;
  log(): void;
}

interface UpdateView {
  state: UpdateState;
  saving: boolean;
  pending: 'apply' | 'check' | null;
  failure: string;
  preferenceError: boolean;
  item?: Release;
  highlights?: Change[];
}

function actionLabel({state: {phase, simulated}, failure, pending}: UpdateView) {
  if (failure) return availablePhases.has(phase) ? '重试更新' : '重试检查';
  if (pending === 'check') return '正在检查';
  if (simulated) {
    if (phase === 'available') return '模拟更新';
    if (phase === 'ready') return '模拟安装';
    if (phase === 'downloading') return '模拟下载中';
  }
  return actions[phase] || '检查更新';
}

function statusMessage({state, failure}: UpdateView, desktop: boolean) {
  const {phase, simulated, version} = state;
  if (failure || state.message) return failure || state.message;
  if (phase === 'ready') return simulated ? '模拟下载完成，等待确认。不会安装或重启。' :
    (version || '新版本') + ' 已下载并校验通过。确认安装后，工作台会重启。';
  if (phase === 'available') return simulated ? '发现模拟新版本 ' + version + '。' :
    '发现新版本 ' + version + '。更新完成后，工作台会自动重启。';
  if (messages[phase]) return messages[phase];
  if (!desktop) return '请在桌面应用中检查更新。';
  return phase !== 'loading' && !state.available ? '未配置更新源。' : '';
}

function UpdatePanel({host, view}: {host: Host; view: UpdateView}) {
  const {state, saving, failure, pending, preferenceError, item, highlights} = view;
  const {phase, simulated, available, received, size, canAutoDownload, autoDownload} = state;
  const busy = saving;
  const tone = failure || ['offline','untrusted','download_failed'].includes(phase) ? 'failed' : phase;
  const message = statusMessage(view, host.desktop);
  return <>
    <header className="settings-update-header">
      <img className="settings-update-mark" alt="" src="/workbench-icon.png"/>
      <div className="settings-update-info">
        <div className="settings-update-title">
          <h3 id="software-updates-heading" tabIndex={-1}>RoleSlate 求职工作台</h3>
          <div className="settings-update-meta">
            <dl className="settings-facts"><dt>当前版本</dt><dd/></dl>
          </div>
        </div>
        <p className="support-tagline">在一处找岗位、做简历、跟进投递。</p>
      </div>
      <div className="update-actions">
        <span className="settings-update-simulation"
          hidden={!simulated || phase === 'available' || phase === 'simulated'}>模拟</span>
        {host.desktop && <button type="button" onClick={host.run}
          className={availablePhases.has(phase) && phase !== 'simulated' ? 'primary' : 'secondary'}
          disabled={busy || !!pending || activePhases.has(phase) || phase === 'loading' || (!available && !failure)}>{actionLabel(view)}</button>}
      </div>
    </header>
    <p className="update-status" role="status" hidden={!message} data-tone={tone}>{message}</p>
    <progress max={100} aria-label="更新下载进度" hidden={phase !== 'downloading'}
      value={size ? Math.min(100, Math.floor((received || 0) * 100 / size)) : 0}/>
    {host.preference && <>
      <Row title="自动下载更新" className="auto-download-row" toggle
        description={<p className="hint">启动工作台或检查更新时下载新版本，安装前需要你确认。</p>}>
        <button type="button" role="switch" aria-label="自动下载更新" onClick={host.toggle}
          style={{visibility: phase === 'loading' ? 'hidden' : undefined}}
          className={autoDownload ? 'switch on' : 'switch'} aria-checked={!!autoDownload}
          disabled={busy || (!canAutoDownload && !autoDownload) || phase === 'installing' || pending === 'apply'}/>
      </Row>
      <p className="update-preference-error" role="alert" hidden={!preferenceError}>
        {preferenceError && '自动下载设置未保存，请重试。'}
      </p>
    </>}
    <section className="settings-update-log">
      <header className="update-summary-heading">
        <h3>{item?.available ? '新版本内容' : '近期更新'}</h3>
        <span className="update-summary-version">{item && [item.version,item.publishedAt].filter(Boolean).join(' · ')}</span>
        <button type="button" className="update-history-link" id="update-log" onClick={host.log}
          aria-label="查看全部更新日志">更新日志</button>
      </header>
      <div className="update-excerpt"><Notes item={item} summary highlights={highlights}/></div>
    </section>
  </>;
}

// The version reader and the optional test bridge own their native children.
// The title, retry and switch nodes stay in place when a status poll resolves.
export function mountUpdatePanel(section: HTMLElement, host: Host, initial: UpdateView) {
  const root = createRoot(section);
  function render(view: UpdateView) {
    flushSync(() => root.render(<UpdatePanel host={host} view={view}/>));
  }
  render(initial);
  return {
    render,
    version: section.querySelector('dd')!,
    versionInfo: section.querySelector<HTMLElement>('.settings-update-meta')!,
    button: section.querySelector<HTMLButtonElement>('.update-actions button'),
    toggle: section.querySelector<HTMLButtonElement>('.auto-download-row .switch'),
    dispose: () => root.unmount(),
  };
}
