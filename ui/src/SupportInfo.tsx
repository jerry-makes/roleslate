import {useState} from 'react';
import {mountPanel} from './SettingsControls';
import type {OverviewHost} from './settings-contract';

type Notify = OverviewHost['notify'];
function SupportInfo({notify}: {notify: Notify}) {
  const [hasPreferences] = useState(() => {
    try { return localStorage.getItem('career-shell-ui') !== null; }
    catch { return false; }
  });
  const [cleared, setCleared] = useState(false);
  function clear() {
    try {
      localStorage.removeItem('career-shell-ui');
      setCleared(true);
      notify('导航偏好已清除。');
    } catch { notify('导航偏好未清除，请重试。', true); }
  }
  return <>
    <section className="settings-privacy-info" aria-labelledby="settings-privacy-heading">
      <h3 id="settings-privacy-heading">资料与隐私</h3>
      <dl className="settings-facts">
        <dt>资料存储</dt><dd>简历、经历和求职记录保存在本机。</dd>
        <dt>外部 AI</dt><dd>使用外部 AI 时，所选服务商会收到你的提问和这次使用的资料。</dd>
      </dl>
      {hasPreferences && <button type="button" className="secondary" hidden={cleared}
        onClick={clear}>清除导航偏好</button>}
    </section>
    <section className="about-usage">
      <h3 className="appearance-group-title">使用说明</h3>
      <p>本工具仅供个人学习使用，不得用于商业用途，包括销售、付费分发和收费代办。</p>
      <p>使用第三方招聘信息时，请遵守来源平台的使用规则和授权范围。</p>
    </section>
  </>;
}

export function renderSupportInfo(target: HTMLElement, notify: Notify) {
  mountPanel(target, <SupportInfo notify={notify}/>);
}
