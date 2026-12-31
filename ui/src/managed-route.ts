import {holdPanel, revealPanelContent} from '../../app/public/panel-motion.mjs';
import {mountJobBoard} from './JobBoard';
import {mountJobCards,mountJobStages} from './JobCards';
import type { Application } from './journey-contract';
import { mountJobDetail } from './JobNavigation';
type Tracking = Application & {
  id?: string;
  next_action?: string;
};
export interface ManagedJob {
  key: string;
  title?: string;
  company?: string;
  location?: string;
  opportunity?: {
    id: string;
  } | null;
  workspace?: {
    id: string;
  } | null;
  application?: (Tracking & {
    events: NonNullable<Application['events']>;
  }) | null;
}
export interface Action {
  id: string;
  title: string;
  dueAt?: string | null;
  jobOpportunityId?: string | null;
  workspaceId?: string | null;
  completed?: boolean;
  unplanned?: boolean;
  ended?: boolean;
}
export interface JobData {
  jobs: ManagedJob[];
  calendar?: Action[];
}
interface PanelCommands {
  schedule(): void;
  selectTab(key: string): void;
}
export interface RouteOptions {
  statuses: Record<string, string>;
  autoSelectFirst?: boolean;
  beforeChange?(): Promise<boolean> | boolean;
  onManage(job: ManagedJob, tab: string): void;
  onSelect(job: ManagedJob | null): void;
  onSchedule?(job: ManagedJob): void;
  onRemove?(job: ManagedJob): void;
  renderPanel(panel: HTMLElement, job: ManagedJob, tab: string, commands: PanelCommands): void;
}
interface PendingRead {
  search?: string;
  status?: string;
  tab?: { owner: string; key: string };
  focus?: 'tab' | 'stage' | 'search';
}
interface RouteHandle {
  holdNavigation(onWait: () => void): (saved: boolean) => 'search' | 'navigation' | undefined;
  update(value: JobData, initial?: {
    key: string;
    tab: string;
  } | null): void;
  previewJourney(key: string, application: Tracking | null | undefined, dirty: boolean): void;
  selectKey(key: string | null, tab?: string, options?: {
    render?: boolean;
  }): void;
  setTab(tab: string): void;
  restoreContext(): boolean;
  readonly selectedKey: string | null;
}
// The shell owns the focus and scroll history and the empty-state links.
// Keep its instances shared with other routes instead of bundling them twice.
type RouteHost = typeof import('../../app/public/time-route-view.mjs');
interface Ports {
  pageState: typeof import('../../app/public/session-navigation.mjs').pageState;
  returningToPage: typeof import('../../app/public/session-navigation.mjs').returningToPage;
  searchTextParts: typeof import('../../app/public/search-highlight.mjs').searchTextParts;
  overflowTitle: typeof import('../../app/public/text-overflow-title.mjs').overflowTitle;
  journeyStatus: typeof import('../../app/public/job-journey.mjs').journeyStatus;
  emptyState: typeof import('../../app/public/ui-surfaces.mjs').emptyState;
  revealJobPanel: typeof import('../../app/public/job-panel-read.mjs').revealJobPanel;
  jobProgress: RouteHost['jobProgress'];
  actionTime: RouteHost['actionTime'];
  prepareTimeRouteHeader: RouteHost['prepareTimeRouteHeader'];
  navigationIcons:typeof import('../../app/public/shell-view.mjs').navigationIcons;
}
export function mountManagedRoute(root: HTMLElement, options: RouteOptions, ports: Ports): RouteHandle {
  const { pageState, returningToPage, searchTextParts, overflowTitle, journeyStatus, emptyState, revealJobPanel, jobProgress, actionTime, prepareTimeRouteHeader, navigationIcons } = ports;
  const priorPane = pageState('job-pane', () => ({ detail: root.classList.contains('managed-show-detail') }));
  const { statuses, onManage, onSelect, onSchedule, onRemove, renderPanel, beforeChange = async () => true } = options;
  let autoSelectFirst = options.autoSelectFirst !== false;
  document.title = '我的岗位 · RoleSlate 求职工作台';
  root.classList.add('time-route-workspace', 'managed-jobs-workspace', 'my-jobs-a');
  let data: JobData, selectedKey: string | null = null, selectedTab = '概览', changeTicket = 0, state = { search: '', status: '' };
  const previews = new Map<string, {
    application: Tracking | null | undefined;
  }>();
  function badgeState(job:ManagedJob) {
    const preview = previews.get(job.key);
    const app = preview?.application ?? job.application;
    const value = journeyStatus(app);
    return {label:value.label,status:app?.status ?? 'following',outcome:value.state,pending:!!preview};
  }
  function paintBadge(badge:HTMLElement,job:ManagedJob) {
    const state = badgeState(job);
    badge.textContent = state.label;
    badge.dataset.status = state.status;
    badge.dataset.outcome = state.outcome;
    badge.dataset.pending = String(state.pending);
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem('career-time-route-view') || '{}');
    for (const k of ['search', 'status'] as const)
      if (typeof saved[k] === 'string')
        state[k] = saved[k];
  }
  catch { }
  const total = prepareTimeRouteHeader();
  const {stages,search,records,lists,detail} = mountJobBoard(root,state.search);
  let tabRow: HTMLElement | null = null;
  function setListTab(row: HTMLElement | null) {
    if (tabRow === row)
      return;
    if (tabRow)
      tabRow.tabIndex = -1;
    tabRow = row;
    if (row)
      row.tabIndex = 0;
  }
  lists.addEventListener('focusin', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-job-key]');
    if (row)
      setListTab(row);
  });
  lists.addEventListener('keydown', e => {
    const row = e.target as HTMLElement;
    if (!row.matches('[data-job-key]') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey)
      return;
    const moves = {
      ArrowDown: row.nextElementSibling,
      ArrowUp: row.previousElementSibling,
      Home: lists.firstElementChild,
      End: lists.lastElementChild
    };
    if (!Object.hasOwn(moves, e.key))
      return;
    e.preventDefault();
    ((moves[e.key as keyof typeof moves] ?? row) as HTMLElement).focus();
  });
  function rememberSelection() {
    if (!autoSelectFirst && !selectedKey)
      return;
    const job = data?.jobs.find(j => j.key === selectedKey), u = new URL(location.href);
    for (const key of ['job', 'opportunity', 'application', 'panel'])
      u.searchParams.delete(key);
    if (job) {
      if (job.opportunity)
        u.searchParams.set('opportunity', job.opportunity.id);
      else if (job.workspace)
        u.searchParams.set('job', job.workspace.id);
      u.searchParams.set('panel', ({ '概览': 'progress', '简历': 'resume', '岗位判断': 'analysis', '投递记录': 'records', '招聘邮箱': 'mail' } as Record<string, string>)[selectedTab] ?? 'progress');
    }
    history.replaceState(null, '', u);
  }
  const matchesQuery = (job: ManagedJob) => [job.title, job.company, job.location].filter(Boolean).join(' ').toLowerCase().includes(state.search.trim().toLowerCase());
  const matches = (job: ManagedJob) => (!state.status || (job.application?.status ?? 'following') === state.status) && matchesQuery(job);
  const remember = () => {
    try {
      sessionStorage.setItem('career-time-route-view', JSON.stringify(state));
    }
    catch { }
  };
  async function change(run: () => void) {
    const own = ++changeTicket;
    if (!await beforeChange() || own !== changeTicket)
      return false;
    run();
    return true;
  }
  // Retain read intents, never closures over the old panel or operations that write.
  // The latest filter and tab are independent, and leave guards still run after reload.
  let deferRead: ((read: PendingRead) => true) | undefined;
  function holdNavigation(onWait: () => void) {
    const pending: PendingRead = {};
    deferRead = read => {
      if (!pending.focus) onWait();
      Object.assign(pending, read);
      return true;
    };
    return (saved: boolean) => {
      deferRead = undefined;
      if (!pending.focus) return;
      if (!saved) return search.value !== state.search ? 'search' as const : 'navigation' as const;
      void change(() => {
        const {search: query, status, tab, focus} = pending;
        const filter = query !== undefined || status !== undefined;
        if (query !== undefined) state.search = query;
        if (status !== undefined) state.status = status;
        const sameJob = tab && selectedKey === tab.owner && data.jobs.some(job => job.key === tab.owner && matches(job));
        if (tab && sameJob) selectedTab = tab.key;
        const restore = document.activeElement === document.body || stages.contains(document.activeElement)
          || !!detail.querySelector('.mj-tabs :focus');
        if (filter) {
          root.classList.remove('managed-show-detail');
          draw();
        } else if (sameJob) drawSelected(true);
        if (restore && focus === 'stage')
          stages.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({preventScroll:true});
        if (restore && focus === 'tab' && sameJob)
          detail.querySelector<HTMLElement>('.mj-tabs [aria-pressed=true]')?.focus({preventScroll:true});
      });
    };
  }
  function paintSelection(key = selectedKey) {
    for (const card of lists.querySelectorAll<HTMLElement>('[data-job-key]')) {
      const active = card.dataset.jobKey === key;
      card.classList.toggle('selected', active);
      card.setAttribute('aria-pressed', String(active));
    }
  }
  function select(job: ManagedJob | null, scroll = false, tab = selectedTab) {
    const changed = !!job && selectedKey !== job.key;
    if (job)
      autoSelectFirst = true;
    selectedKey = job?.key ?? null;
    selectedTab = tab;
    onSelect(job ?? null);
    paintSelection();
    drawSelected(changed);
    if (scroll && job) {
      root.classList.add('managed-show-detail');
      if (innerWidth <= 760)
        detail.querySelector<HTMLElement>('.managed-back')?.focus({ preventScroll: true });
    }
  }
  let releaseDetail: (() => void) | undefined;
  let cancelHold: (() => void) | undefined;
  function drawSelected(enter = false) {
    cancelHold?.();
    cancelHold = undefined;
    const previous = enter && detail.getClientRects().length
      ? detail.querySelector<HTMLElement>('.density-detail-content:not([hidden])') : null;
    const otherJob = !!previous && previous.dataset.owner !== selectedKey;
    const prior = otherJob ? previous : previous?.querySelector<HTMLElement>('.mj-panel:not([hidden])');
    const job = data?.jobs.find(j => j.key === selectedKey && matches(j));
    detail.hidden = !job;
    releaseDetail?.();
    releaseDetail = undefined;
    detail.replaceChildren();
    rememberSelection();
    if (!job) {
      root.classList.remove('managed-show-detail');
      return;
    }
    detail.dataset.jobKey = job.key;
    const switchTab = (key: string) => deferRead?.({tab:{owner: job.key, key}, focus:'tab'}) || void change(() => {
      if (selectedTab === key)
        return;
      selectedTab = key;
      drawSelected(true);
      detail.querySelector<HTMLElement>('.mj-tabs [data-management-tab="'+CSS.escape(key)+'"]')?.focus({ preventScroll: true });
    });
    const {panel, release} = mountJobDetail(detail,job,{
      back: () => void change(() => {
        root.classList.remove('managed-show-detail');
        revealPanelContent(lists.parentElement);
        lists.querySelector<HTMLElement>('[data-job-key="' + CSS.escape(selectedKey!) + '"]')?.focus({ preventScroll: true });
      }),
      manage: () => void change(() => onManage(job, '岗位信息')),
      remove: onRemove ? () => void change(() => onRemove(job)) : undefined
    },selectedTab,switchTab,navigationIcons,enter);
    releaseDetail = release;
    const body = panel.parentElement!;
    body.dataset.owner = job.key;
    renderPanel(panel, job, selectedTab, { schedule: () => void change(() => onSchedule?.(job)), selectTab: switchTab });
    if (!prior || !panel.hasAttribute('aria-busy')) {
      revealJobPanel(panel);
      return;
    }
    const tabs = body.querySelector<HTMLElement>('.mj-tabs')!;
    const trigger = otherJob ? lists.querySelector('[data-job-key="'+CSS.escape(job.key)+'"]')
      : tabs.querySelector('[aria-pressed=true]');
    const indicate = (key?: string|null) => {
      if (otherJob) paintSelection(key);
      else for (const button of tabs.querySelectorAll<HTMLElement>('[data-management-tab]'))
        button.setAttribute('aria-pressed', String(button.dataset.managementTab === key));
    };
    const next = otherJob ? body : panel;
    indicate(otherJob ? prior.dataset.owner : prior.dataset.managementTab);
    next.hidden = true;
    next.before(prior);
    const commit = () => {
      prior.remove();
      next.hidden = false;
      indicate(otherJob ? selectedKey : selectedTab);
      revealJobPanel(panel);
    };
    const finish = holdPanel(prior, trigger, commit);
    const observer = new MutationObserver(() => {
      if (panel.hasAttribute('aria-busy')) return;
      cancelHold?.();
      cancelHold = undefined;
      if (next.hidden) commit();
    });
    observer.observe(panel, {attributes:true, attributeFilter:['aria-busy']});
    cancelHold = () => {observer.disconnect();finish();};
  }
  let releaseRows:(()=>void)|undefined, releaseStages:(()=>void)|undefined;
  function stageCounts() {
    return [['', '全部'], ...Object.entries(statuses)].map(([value,label])=>({
      value,label,
      count:data.jobs.filter(j=>!value||(j.application?.status ?? 'following')===value).length
    }));
  }
  function draw() {
    if (!data)
      return;
    remember();
    const jobs = data.jobs.filter(matches), scroll = lists.scrollTop, restoreListFocus = lists.contains(document.activeElement), tabKey = tabRow?.dataset.jobKey;
    total.textContent = data.jobs.length + ' 个岗位';
    releaseStages?.();
    releaseRows?.();
    releaseRows = undefined;
    stages.replaceChildren();
    lists.replaceChildren();
    releaseStages = mountJobStages(stages,stageCounts(),state.status,(value,control)=>deferRead?.({status:value,focus:'stage'}) || void change(()=>{
      const restore = document.activeElement === control;
      state.status = value;
      root.classList.remove('managed-show-detail');
      draw();
      if (restore)
        stages.querySelector<HTMLElement>('button[aria-pressed=true]')?.focus({preventScroll:true});
    }));
    if (autoSelectFirst && !jobs.some(j => j.key === selectedKey)) {
      selectedKey = jobs[0]?.key ?? null;
      selectedTab = '概览';
      onSelect(jobs[0] ?? null);
    }
    if (!data.jobs.length)
      emptyState(lists, {
        title: '还没有开始跟进的岗位',
        icon: 'job',
        primary: { label: '添加已有岗位', href: '/opportunities#new-from-my-jobs' },
        secondary: { label: '去岗位池找', href: '/opportunities' }
      });
    else if (!jobs.length) {
      const elsewhere = state.status && state.search.trim() ? data.jobs.filter(matchesQuery).length : 0;
      const acrossStages = elsewhere ? {
        label: '跨阶段查看（' + elsewhere + '）',
        onClick: () => void change(() => {
          state.status = '';
          root.classList.remove('managed-show-detail');
          draw();
          stages.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
        })
      } : undefined;
      emptyState(lists, {
        secondary: acrossStages,
        title: '没有符合条件的岗位',
        icon: 'search',
        primary: {
          label: state.search.trim() ? '清空搜索' : '清空筛选',
          onClick: () => {
            if (state.search.trim())
              search.value = state.search = '';
            else
              state.status = '';
            remember();
            draw();
            search.focus({ preventScroll: true });
          }
        }
      }).classList.add('mj-filter-empty');
    }
    else
      releaseRows = mountJobCards(lists,jobs,{
        search:state.search,split:searchTextParts,overflowTitle,badge:badgeState,
        open:job=>void change(()=>select(job,true)),
        progress:job=>jobProgress(data,job),actionTime
      });
    const findRow = (key?: string | null) => key ? lists.querySelector<HTMLElement>('[data-job-key="' + CSS.escape(key) + '"]') : null;
    setListTab(findRow(tabKey) ?? findRow(selectedKey) ?? lists.querySelector<HTMLElement>('[data-job-key]'));
    if (restoreListFocus)
      (tabRow as HTMLElement | null)?.focus({ preventScroll: true });
    records.classList.toggle('managed-empty', !jobs.length);
    root.classList.toggle('managed-no-results', !jobs.length);
    drawSelected();
    paintSelection();
    lists.scrollTop = scroll;
  }
  const filterSearch = async (retry = false) => {
    const value = search.value;
    if (deferRead?.({search:value,focus:'search'})) return;
    if (!await change(() => {
      state.search = value;
      root.classList.remove('managed-show-detail');
      draw();
    }) && !retry && search.value === value)
      search.value = state.search;
  };
  search.oninput = () => void filterSearch();
  search.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing && search.value !== state.search) {
      event.preventDefault();
      void filterSearch(true);
    }
  };
  return {
    holdNavigation,
    update(value, initial) {
      data = value;
      previews.clear();
      const requested = initial?.key && data.jobs.find(job => job.key === initial.key);
      if (requested) {
        if (state.status && state.status !== (requested.application?.status ?? 'following'))
          state.status = '';
        if (!matches(requested))
          state.search = search.value = '';
        selectedKey = requested.key;
        selectedTab = initial.tab;
        onSelect(requested);
        root.classList.toggle('managed-show-detail', priorPane.detail !== false);
      }
      draw();
      if (requested && !returningToPage() && innerWidth <= 760)
        detail.querySelector<HTMLElement>('.managed-back')?.focus({ preventScroll: true });
    },
    previewJourney(key, application, dirty) {
      if (dirty)
        previews.set(key, { application });
      else
        previews.delete(key);
      const job = data.jobs.find(job => job.key === key);
      if (!dirty) {
        const counts = stageCounts();
        for (const [index, b] of [...stages.children].entries()) {
          const stage = counts[index];
          if (stage?.label)
            b.textContent = stage.label + ' ' + stage.count;
        }
      }
      if (job)
        for (const badge of root.querySelectorAll<HTMLElement>('.time-status'))
          if (badge.closest<HTMLElement>('[data-job-key]')?.dataset.jobKey === key)
            paintBadge(badge, job);
    },
    selectKey(key, tab, { render = true } = {}) {
      selectedKey = key;
      if (tab)
        selectedTab = tab;
      paintSelection();
      if (render)
        drawSelected();
    },
    setTab(tab) {
      selectedTab = tab;
      drawSelected();
    },
    restoreContext() {
      const job = data.jobs.find(j => j.key === selectedKey && matches(j));
      onSelect(job ?? null);
      return !!job;
    },
    get selectedKey() { return selectedKey; }
  };
}
