import type {ReactNode} from 'react';
import {mountView} from './mount-rows';

interface Requirement {
  title: string;
  status: string;
  reason?: string;
  explanation?: string;
}

export interface SavedReport {
  title: string;
  jdText?: string;
  result: {
    heading?: string;
    status?: string;
    eligibility?: string;
    fit?: string;
    risk?: {summary?: string; findings: string[]};
    details: Requirement[];
    questions: string[];
    next: string[];
    suggestions: string[];
  };
}

interface Copy {
  analysisText: (value: string, context?: {gates: string[]; question?: string}) => string;
  analysisQuestion: (value?: string) => string | undefined;
}

const statusTone = new Map([
  ['已有事实满足要求', 'good'], ['直接证据较充分', 'good'],
  ['已有部分相关经历', 'warn'],
  ['已确认存在差距', 'gap'], ['已确认不满足要求', 'gap']
]);

function Chapter({title, status, decision, children}: {
  title: string; status?: string; decision?: boolean; children: ReactNode;
}) {
  return <section>
    <h3>{title}{status !== undefined && <span className="analysis-report-status">{status}</span>}</h3>
    <div className={decision ? 'analysis-report-section-body analysis-report-decision' : 'analysis-report-section-body'}>{children}</div>
  </section>;
}

function Evidence({rows, format}: {rows: Requirement[]; format: Copy['analysisText']}) {
  const facts = rows.filter(row => row.reason || row.explanation);
  return <>
    <Chapter title="岗位要求与当前事实">
      {rows.map((row, index) => {
        const tone = statusTone.get(row.status);
        return <div key={index} className="analysis-report-requirement analysis-report-status-row">
          <h4>{row.title}</h4>
          <span className={tone ? 'analysis-report-status ' + tone : 'analysis-report-status'}>{format(row.status)}</span>
        </div>;
      })}
    </Chapter>
    {facts.length > 0 && <Chapter title="已有依据">
      {facts.map((row, index) => <div key={index} className="analysis-report-requirement">
        {facts.length > 1 && <h4>{row.title}</h4>}
        {Array.from(new Set([row.reason, row.explanation])).map(line => line ? <p key={line}>{format(line)}</p> : null)}
      </div>)}
    </Chapter>}
  </>;
}

function ReportBody({item, meta, copy}: {item: SavedReport; meta: string; copy: Copy}) {
  const report = item.result;
  const {analysisText, analysisQuestion} = copy;
  // Only promote an unanswered question when the saved action asks for it.
  const context = {
    gates: report.details.filter(row => row.status === '已确认不满足要求').map(row => row.title).filter(Boolean),
    question: report.next[0] === '补充关键信息' ? analysisQuestion(report.questions[0]) : undefined
  };
  const lists = [
    ['待核实事项', report.questions, analysisQuestion],
    ['下一步', report.next, analysisText],
    ['简历建议', report.suggestions, analysisText]
  ] as const;
  return <>
    <header><h2>{item.title}</h2><p className="analysis-report-meta">{meta}</p></header>
    <Chapter title="当前判断" decision
      status={report.status && report.status !== '足以判断' ? analysisText(report.status) : undefined}>
      {report.heading && <p className="analysis-report-lead">{analysisText(report.heading, context)}</p>}
      {[report.eligibility, report.fit].map((line, index) => line &&
        !['目前未达到核心匹配偏弱的判断条件', '现有信息不足以判定匹配偏弱'].includes(line)
        ? <p key={index}>{analysisText(line, context)}</p> : null)}
    </Chapter>
    {report.risk && <Chapter title="岗位风险">
      {[report.risk.summary, ...report.risk.findings].map((line, index) => line ? <p key={index}>{line}</p> : null)}
    </Chapter>}
    {report.details.length > 0 && <Evidence rows={report.details} format={analysisText}/>}
    {lists.map(([label, rows, format]) => rows.length > 0 &&
      <Chapter key={label} title={label}><ul>{rows.map((line, index) => <li key={index}>{format(line)}</li>)}</ul></Chapter>)}
    {item.jdText && <details>
      <summary>分析时的职位描述</summary>
      <p className="analysis-report-jd">{item.jdText}</p>
    </details>}
  </>;
}

// The host owns navigation, focus, removal and continuation after mount.
export function mountSavedReport(host: HTMLElement, item: SavedReport, meta: string, copy: Copy) {
  return mountView(host, <ReportBody item={item} meta={meta} copy={copy}/>);
}

// The custom menu re-parents the native select. Mount only its children
// so that unmounting never competes with the keyboard/menu controller.
export function mountChapterSelect(host: HTMLElement, headings: readonly HTMLHeadingElement[]) {
  const choice = document.createElement('select');
  choice.setAttribute('aria-label', '跳至章节');
  choice.dataset.menuMinWidth = '184';
  host.append(choice);
  const release = mountView(choice, headings.map((heading, index) =>
    <option key={index} value={String(index)}>{heading.firstChild!.textContent}</option>));
  return {choice, release};
}
