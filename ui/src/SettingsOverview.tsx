import {useLayoutEffect, useRef, useState} from 'react';
import {Entry, Panel, SwitchRow, mountPanel} from './SettingsControls';
import {DirectoryRow} from './DirectoryRow';
import {closeModes} from './settings-contract';
import type {OverviewHost, PreferenceChange, SystemAPI, SystemPreferences} from './settings-contract';

function checked(result: SystemPreferences) {
  if (!closeModes.some(([id]) => id === result?.closeMode)) throw Error('invalid_close_mode');
  return result;
}

function SystemPanel({host, api}: {host: OverviewHost; api: SystemAPI}) {
  const [prefs, setPrefs] = useState<SystemPreferences>();
  const [retry, setRetry] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  async function read() {
    setRetry(false);
    try { setPrefs(checked(await api.preferences())); }
    catch {
      setRetry(true);
      host.notify('无法读取系统设置。', true);
    }
  }
  useLayoutEffect(() => { void read(); }, [api]);
  async function save(patch: PreferenceChange) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try { setPrefs(checked(await api.save(patch))); }
    catch { host.notify('设置未保存，请重试。', true); }
    finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const title = '关闭主窗口时';
  function selectMode() {
    if (!prefs || saving.current) return;
    host.choose({
      title, name:'closeMode', options:closeModes, value:prefs.closeMode,
      apply:closeMode => void save({closeMode}),
    });
  }
  return <Panel title="系统与任务" busy={busy}>
    <SwitchRow host={host} title="获取岗位时阻止自动休眠" icon={host.iconPath('power')}
      disabled={!prefs} checked={prefs?.wakeDuringCollection}
      change={() => prefs && void save({wakeDuringCollection:!prefs.wakeDuringCollection})}/>
    <Entry title={title} icon={host.iconPath('window')} next={host.iconPath('next')}
      aria-haspopup="dialog" onClick={selectMode} disabled={!prefs}>
      <span className="settings-current-value">{closeModes.find(([id]) => id === prefs?.closeMode)?.[1]}</span>
    </Entry>
    <button type="button" className="secondary" hidden={!retry} onClick={read}>重新读取</button>
  </Panel>;
}

function Overview({host}: {host: OverviewHost}) {
  const next = host.iconPath('next');
  return <>
    <Panel title="界面与阅读">
      <Entry title="主题与外观" id="settings-tab-appearance" icon={host.iconPath('accent')} next={next}
        onClick={e => host.open('appearance', e.currentTarget)}/>
    </Panel>
    {host.system && <SystemPanel host={host} api={host.system}/>}
    <Panel title="文件与数据">
      <DirectoryRow host={host}/>
      <Entry title="完整备份与恢复" id="settings-tab-backup" icon={host.iconPath('backup')} next={next}
        onClick={e => host.open('backup', e.currentTarget)}/>
      <Entry title="导出日志" id="settings-tab-logs" icon={host.iconPath('support')} next={next}
        onKeyDown={e => {
          if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
        }}
        onClick={e => { if (e.detail <= 1) host.exportLogs(e.currentTarget); }}/>
    </Panel>
    <Panel title="帮助">
      <Entry title="关于" id="settings-tab-help" icon={host.iconPath('help')} next={next}
        onClick={e => host.open('about', e.currentTarget)}/>
    </Panel>
  </>;
}

export function renderOverview(target: HTMLElement, host: OverviewHost) {
  mountPanel(target, <Overview host={host}/>);
}
