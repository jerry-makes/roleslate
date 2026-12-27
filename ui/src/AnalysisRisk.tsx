import type {Review, RiskFinding} from '../../app/job-ai-risk-contract';
import {mountView} from './mount-rows';

// The short headline must come from a finding anchored to the current JD.
function headlineFinding(findings: RiskFinding[], jdText?: string) {
  if (typeof jdText !== 'string') return null;
  for (const finding of findings) {
    const reason = typeof finding?.reason === 'string' ? finding.reason.trim() : '';
    if (!reason || typeof finding.quote !== 'string' ||
        finding.quote.trim().length < 4 || !jdText.includes(finding.quote)) continue;
    const firstSentence = reason.match(/^[^。！？\n]+[。！？]/u)?.[0];
    const text = reason.length <= 64 ? reason : firstSentence;
    if (text && text.length <= 64 && !['疑似风险', 'AI 提示疑似风险'].includes(text.replace(/[。！]$/u, ''))) {
      return {finding, text};
    }
  }
  return null;
}

function Evidence({review, jdText}: {review: Review; jdText?: string}) {
  const findings = (review.findings ?? []).filter(Boolean);
  const lead = headlineFinding(findings, jdText);
  const headline = lead && !lead.text.startsWith('疑似风险：') ? '疑似风险：' + lead.text : lead?.text;
  return <>
    <header>
      <h3>{headline ?? 'AI 提示疑似风险'}</h3>
      {review.cached && <span>复用结果</span>}
    </header>
    {findings.length > 0 && <details>
      <summary>{`查看原文依据（${findings.length} 项）`}</summary>
      {findings.map((finding, index) => <article key={index}>
        {finding.reason && !(finding === lead?.finding && finding.reason.trim() === lead.text) &&
          <p>{finding.reason}</p>}
        {finding.quote && <blockquote>{finding.quote}</blockquote>}
      </article>)}
    </details>}
    {!!review.unknowns?.length && <ul>
      {review.unknowns.map((unknown, index) => <li key={index}>{unknown}</li>)}
    </ul>}
    {review.checkedAt && <time dateTime={review.checkedAt}>{new Date(review.checkedAt).toLocaleString('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    })}</time>}
  </>;
}

// Both callers reposition this section next to an existing native report.
export function renderAnalysisRisk(parent: HTMLElement, review?: Review | null, jdText?: string) {
  if (review?.status !== 'suspected') return null;
  const root = document.createElement('section');
  root.className = 'analysis-risk-review';
  root.dataset.status = review.status;
  mountView(root, <Evidence review={review} jdText={jdText}/>);
  parent.append(root);
  return root;
}
