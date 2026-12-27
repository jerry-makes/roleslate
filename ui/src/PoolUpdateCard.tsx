import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {mountPoolMetrics} from './PoolMetrics.tsx';
import {isPoolRunning, type createProgressPanel} from './PoolProgress.tsx';
import type {History, Metric, Metrics, comparePoolAnnouncements, comparePoolMetrics,
  validatePoolUpdateHistory} from '../../app/pool-update-statistics.mjs';

type Panel = ReturnType<typeof createProgressPanel>;
type EventData = Parameters<Panel['setProgress']>[0] & {committedBatches?:number};
type Key = Metric|'announcements';

interface Options {
  root:HTMLElement;
  progressRow:HTMLElement;
  settingsPanel:HTMLElement;
  onRetryFailed(id?:string):void;
  onSettingsOpen():void;
  onRestart?:()=>void;
}

interface Services {
  createPoolSyncPanel(channels:Parameters<typeof createProgressPanel>[0]):Panel;
  setNotificationView(element:HTMLElement, view:string|null):void;
  dropdownChevron():SVGElement;
  anchoredPopover(anchor:HTMLElement,panel:HTMLElement,options:{
    width:number;above:boolean;menu?:boolean
  }):{show():void;hide():void;position():void};
  comparePoolAnnouncements:typeof comparePoolAnnouncements;
  comparePoolMetrics:typeof comparePoolMetrics;
  validatePoolUpdateHistory:typeof validatePoolUpdateHistory;
}

function Toolbar() {
  return <header>
    <div>
      <h2 id="pool-update-card-title">岗位池更新</h2>
      <div className="pool-update-subtitle"><span className="pool-update-scope"/></div>
    </div>
    <div className="pool-update-actions">
      <div className="pool-fetch-actions">
        <div className="pool-update-more">
          <button type="button" className="secondary small">更多</button>
          <div className="pool-update-more-choices" id="pool-update-more-choices">
            <button type="button" className="secondary small" id="pool-update-details" disabled>更新详情</button>
            <button type="button" className="secondary small pool-collection-settings" disabled
              aria-label="采集设置" aria-haspopup="dialog">采集设置</button>
          </div>
          <span className="pool-update-settings-position" aria-hidden="true"/>
        </div>
      </div>
    </div>
  </header>;
}

function bindMenus(card:HTMLElement,panel:Panel,{settingsPanel,onSettingsOpen}:Options,services:Services) {
  const details = card.querySelector<HTMLButtonElement>('#pool-update-details')!;
  const settings = card.querySelector<HTMLButtonElement>('.pool-collection-settings')!;
  const more = card.querySelector<HTMLButtonElement>('.pool-update-more > button')!;
  // Electron supports the popover invoker option ahead of this project's DOM declarations.
  const choices = card.querySelector<HTMLElement & {showPopover(options:{source:HTMLElement}):void}>('#pool-update-more-choices')!;
  const anchor = card.querySelector<HTMLElement>('.pool-update-settings-position')!;
  more.append(services.dropdownChevron());
  const menu = services.anchoredPopover(more,choices,{width:168,above:false,menu:true});
  // Provide the actual invoker so light dismiss cannot reopen the menu on the same click.
  more.setAttribute('popovertarget',choices.id);
  choices.addEventListener('beforetoggle',event=>more.setAttribute('aria-expanded',String(event.newState==='open')));
  more.onclick = event => {
    event.preventDefault();
    if (choices.matches(':popover-open')) return menu.hide();
    choices.showPopover({source:more});
    menu.position();
    choices.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
  };
  details.onclick = () => {
    menu.hide();
    more.focus({preventScroll:true});
    panel.open(true);
  };
  const popup = services.anchoredPopover(anchor,settingsPanel,{width:300,above:false});
  function closeSettings() {
    const restore = settingsPanel.contains(document.activeElement);
    popup.hide();
    if (restore) more.focus({preventScroll:true});
  }
  function openSettings() {
    if (settings.disabled) return;
    menu.hide();
    more.focus({preventScroll:true});
    onSettingsOpen();
    popup.show();
    settingsPanel.querySelector<HTMLElement>('input:not(:disabled),select:not(:disabled),button:not(:disabled)')?.focus({preventScroll:true});
  }
  settings.onclick = () => settingsPanel.matches(':popover-open') ? closeSettings() : openSettings();
  settings.setAttribute('aria-controls',settingsPanel.id);
  settingsPanel.addEventListener('keydown',event=>{
    if (event.key==='Escape' && settingsPanel.matches(':popover-open')) {
      event.preventDefault();
      event.stopPropagation();
      closeSettings();
    }
  });
  return {details,settings,openSettings,closeSettings};
}

export function createUpdateCard(options:Options, services:Services) {
  const {root,progressRow,onRetryFailed,onRestart,settingsPanel} = options;
  const card = document.createElement('section');
  card.className = 'pool-update-card';
  card.setAttribute('aria-labelledby','pool-update-card-title');
  const toolbar = createRoot(card);
  flushSync(()=>toolbar.render(<Toolbar/>));
  const metrics = root.querySelector<HTMLElement>('.pool-gallery-risks')!;
  metrics.classList.add('pool-update-metrics');
  card.append(metrics);
  const renderMetrics = mountPoolMetrics(card.querySelector('.pool-update-scope')!,metrics);
  const panel = services.createPoolSyncPanel({
    progressRow,feedback:document.getElementById('discovery-feedback')!,
    stop:document.querySelector<HTMLButtonElement>('#discovery-stop')!,onRestart,
    onRetry:(scope,id)=>scope==='failed' ? onRetryFailed(id) : document.getElementById('discovery-refresh')!.click()
  });

  // Preserve the acquisition button, progress nodes and metric buttons bound by the host.
  const fetchButton = document.getElementById('discovery-refresh')!;
  card.querySelector('.pool-fetch-actions')!.prepend(fetchButton);
  document.body.append(settingsPanel);
  const fetchLabel = fetchButton.querySelector('span')!, idleLabel = fetchLabel.textContent;
  fetchButton.setAttribute('aria-controls',panel.element.id);
  fetchButton.classList.remove('secondary');
  const {details,settings,closeSettings,openSettings} = bindMenus(card,panel,options,services);
  root.querySelector('.pool-table-controls')!.prepend(card);
  let counts:Partial<Metrics>|null = null, announcementCount:number|null = null;
  let history:History|null = null, runHistory:History|null = null;
  let filtered = false, metric:Key = 'all';
  let running = false, settling = false, hasCommits = false, unavailable = false;
  function paint() {
    services.setNotificationView(card,Number.isSafeInteger(counts?.all) && !filtered && metric==='all' ? 'pool:all' : null);
    const live = (running || settling) && hasCommits;
    const source = {history:live ? runHistory : history, running:live};
    const change = unavailable ? {baseline:null,deltas:{}} : services.comparePoolMetrics({...source,metrics:counts,filtered});
    const announcements = unavailable ? null : services.comparePoolAnnouncements({...source,count:announcementCount ?? undefined});
    renderMetrics({counts,announcementCount,metric,filtered,change,announcements});
  }
  paint();
  return {
    element:card,panel,openSettings,closeSettings,
    setCollectionDisabled(disabled:boolean) {
      settings.disabled = disabled;
      panel.setRetryDisabled(disabled);
      if (disabled) closeSettings();
      if (disabled) fetchButton.setAttribute('aria-busy','true');
      else fetchButton.removeAttribute('aria-busy');
      const label = disabled ? '获取中…' : idleLabel;
      if (fetchLabel.textContent!==label) fetchLabel.textContent = label;
    },
    selectMetric(value:Key) { metric = value; paint(); },
    setCounts(value:Partial<Metrics>|null,{isFiltered=false,selectedMetric='all'}:{isFiltered?:boolean;selectedMetric?:Key}={}) {
      counts = value;
      filtered = isFiltered;
      metric = selectedMetric;
      paint();
    },
    setAnnouncementCount(value:number|null) { announcementCount = value; paint(); },
    setHistory(value:History|null,{settled=false}={}) {
      try { history = value ? services.validatePoolUpdateHistory(value) : null; }
      catch { history = null; }
      if (settled) {
        running = settling = hasCommits = unavailable = false;
        runHistory = null;
      }
      paint();
    },
    invalidateComparison() {
      running = settling = false;
      runHistory = null;
      unavailable = true;
      paint();
    },
    setProgress(value:EventData,options?:Parameters<Panel['setProgress']>[1]) {
      const next = isPoolRunning(value.status);
      if (next && !running) {
        runHistory = history;
        settling = hasCommits = unavailable = false;
      }
      if (next && ((value.committedBatches ?? 0)>0 || (value.added ?? 0)>0 || (value.updated ?? 0)>0)) hasCommits = true;
      if (running && !next) settling = value.status!=='cached';
      running = next;
      card.dataset.updateState = String(value.status);
      panel.setProgress(value,options);
      details.disabled = false;
      paint();
    }
  };
}
