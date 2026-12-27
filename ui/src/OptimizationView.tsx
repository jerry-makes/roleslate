import {mountView} from './mount-rows';
import type {LibraryEntry} from './ResumeInventory';

interface OptimizationView {
  saved: Pick<LibraryEntry, 'id' | 'name'>[];
  jobs: {key: string; company?: string; title?: string}[];
  selectedId: string;
  selectedJob: string;
  factConflictMessage: string;
  back(): void;
  analyze(): void;
  restore(): void;
  reject(): void;
  save(): void;
}

// Keep stable native controls for keyboard navigation, decorated selects and
// the draft controller. The two document surfaces remain owned by the editor.
interface Controls {
  back: HTMLButtonElement;
  picker: HTMLFormElement;
  resume: HTMLSelectElement;
  job: HTMLSelectElement;
  run: HTMLButtonElement;
  jobEmpty: HTMLDivElement;
  jd: HTMLDetailsElement;
  jdSummary: HTMLElement;
  jdSummaryLabel: HTMLSpanElement;
  jdBody: HTMLDivElement;
  jdTitle: HTMLElement;
  jdText: HTMLParagraphElement;
  jdError: HTMLDivElement;
  status: HTMLParagraphElement;
  configure: HTMLAnchorElement;
  edit: HTMLAnchorElement;
  completeJob: HTMLAnchorElement;
  assessment: HTMLDetailsElement;
  summary: HTMLElement;
  assessmentBody: HTMLDivElement;
  factNotice: HTMLParagraphElement;
  grid: HTMLDivElement;
  originalTab: HTMLButtonElement;
  resultTab: HTMLButtonElement;
  originalTitle: HTMLHeadingElement;
  sourceName: HTMLSpanElement;
  original: HTMLElement;
  resultTitle: HTMLHeadingElement;
  restore: HTMLButtonElement;
  empty: HTMLDivElement;
  result: HTMLElement;
  choices: HTMLElement;
  rejectButton: HTMLButtonElement;
  options: HTMLDivElement;
  footer: HTMLElement;
  nameLabel: HTMLLabelElement;
  name: HTMLInputElement;
  selectedCount: HTMLSpanElement;
  actions: HTMLDivElement;
  supplement: HTMLAnchorElement;
  saveButton: HTMLButtonElement;
}
type Bind = <K extends keyof Controls>(key: K) => (element: Controls[K] | null) => void;

function SourcePicker({bind, view}: {bind: Bind; view: OptimizationView}) {
  return <section className="ro-source-card">
    <form ref={bind('picker')} className="ro-picker">
      <label>简历<select ref={bind('resume')} aria-label="简历">
        {view.saved.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>目标岗位<select ref={bind('job')} aria-label="目标岗位" data-wide-options="true">
        {view.jobs.map(item => <option key={item.key} value={item.key}>{[item.company,item.title].filter(Boolean).join(' · ')}</option>)}
        {!view.jobs.length && <option value="">暂无可选岗位</option>}
      </select></label>
      <button ref={bind('run')} type="button" className="primary">✧ AI 分析并优化</button>
    </form>
    <div ref={bind('jobEmpty')} className="ro-job-empty" hidden>
      <span className="ro-job-empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 7h18v13H3zM8 7V4h8v3M3 12h18"/>
        </svg>
      </span>
      <div className="ro-job-empty-copy">
        <strong>没有目标岗位</strong>
        <p>添加岗位后，即可按岗位要求优化简历。</p>
      </div>
      <a className="ro-job-empty-link" href="/my-jobs">前往我的岗位</a>
    </div>
    <details ref={bind('jd')} className="ro-jd">
      <summary ref={bind('jdSummary')} className="ui-disclosure-summary"><span ref={bind('jdSummaryLabel')}>查看岗位要求</span></summary>
      <div ref={bind('jdBody')} className="ro-jd-body">
        <strong ref={bind('jdTitle')}/><p ref={bind('jdText')}/><div ref={bind('jdError')} className="ro-jd-error"/>
      </div>
    </details>
  </section>;
}

function Comparison({bind}: {bind: Bind}) {
  return <>
    <div className="ro-mobile-tabs" role="group" aria-label="切换对比简历">
      <button ref={bind('originalTab')} type="button" className="secondary" data-pane="original">母版原文</button>
      <button ref={bind('resultTab')} type="button" className="secondary" data-pane="result">优化结果</button>
    </div>
    <div ref={bind('grid')} className="ro-grid">
      <section className="ro-pane">
        <header><h2 ref={bind('originalTitle')}>母版原文</h2><span ref={bind('sourceName')}/></header>
        <article ref={bind('original')} className="ro-document"/>
      </section>
      <section className="ro-pane ro-result">
        <header>
          <h2 ref={bind('resultTitle')} aria-live="polite">优化后的简历</h2>
          <button ref={bind('restore')} type="button" className="rm-text-button" hidden>恢复原文</button>
        </header>
        <div ref={bind('empty')} className="ro-result-empty"><span className="ro-spark">✧</span><h3>尚无优化结果</h3></div>
        <article ref={bind('result')} className="ro-document" aria-label="优化后的简历" hidden/>
      </section>
    </div>
    <section ref={bind('choices')} className="ro-job-choices" hidden>
      <header>
        <h2>可采纳的建议</h2>
        <button ref={bind('rejectButton')} type="button" className="rm-text-button">不采纳本次建议</button>
      </header>
      <div ref={bind('options')} className="ro-job-options"/>
    </section>
  </>;
}

export function mountOptimizationView(host: HTMLElement, view: OptimizationView) {
  const controls = {} as Controls;
  const bind: Bind = key => element => { if (element) controls[key] = element; };
  const unmount = mountView(host, <>
    <header className="ro-heading">
      <button ref={bind('back')} type="button" className="rm-back" title="全部简历" aria-label="全部简历">
        <span className="rm-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg></span>
      </button>
      <h1>岗位版优化</h1>
    </header>
    <SourcePicker bind={bind} view={view}/>
    <div className="ro-status-line">
      <p ref={bind('status')} className="ro-status" role="status" aria-live="polite"/>
      <a ref={bind('configure')} className="ui-action-link secondary" href="/api-config" hidden>前往 AI 配置</a>
      <a ref={bind('edit')} className="ui-action-link secondary" hidden>打开编辑</a>
      <a ref={bind('completeJob')} className="ui-action-link secondary" hidden>查看岗位信息</a>
    </div>
    <details ref={bind('assessment')} className="ro-assessment" hidden>
      <summary ref={bind('summary')}/><div ref={bind('assessmentBody')} className="ro-assessment-body"/>
    </details>
    <p ref={bind('factNotice')} className="ro-fact-conflict" role="status" hidden>{view.factConflictMessage}</p>
    <Comparison bind={bind}/>
    <footer ref={bind('footer')} className="ro-footer">
      <label ref={bind('nameLabel')} hidden>岗位版名称<input ref={bind('name')} maxLength={200} aria-label="岗位版名称"/></label>
      <span ref={bind('selectedCount')} className="ro-job-count" aria-live="polite" hidden/>
      <div ref={bind('actions')} className="ro-footer-actions">
        <a ref={bind('supplement')} className="ro-fact-link" href="/profile" title="前往我的经历">补充真实资料</a>
        <button ref={bind('saveButton')} type="button" className="primary" disabled>保存岗位版</button>
      </div>
    </footer>
  </>);
  const {grid, originalTab, resultTab} = controls;
  function switchPane(key: 'original' | 'result') {
    grid.dataset.mobilePane = key;
    for (const tab of [originalTab, resultTab]) tab.setAttribute('aria-pressed', String(tab.dataset.pane === key));
  }
  controls.resume.value = view.selectedId;
  controls.job.value = view.jobs.length ? view.selectedJob : '';
  controls.back.onclick = view.back;
  controls.picker.onsubmit = event => { event.preventDefault(); view.analyze(); };
  controls.run.onclick = view.analyze;
  controls.restore.onclick = view.restore;
  controls.rejectButton.onclick = view.reject;
  controls.saveButton.onclick = view.save;
  originalTab.onclick = () => switchPane('original');
  resultTab.onclick = () => switchPane('result');
  return {...controls, switchPane, unmount};
}
