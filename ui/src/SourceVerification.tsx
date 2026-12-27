import {mountRows} from './mount-rows';

type SearchLine = string | readonly string[];

interface Verification {
  checked: number;
  passed: number;
  byOutcome?: Partial<Record<'sources' | 'jobs' | 'notices' | 'duplicates', number>>;
  knownDuplicates?: number;
  jobWrites?: Partial<Record<'added' | 'updated' | 'active' | 'unconfirmed', number>>;
}

interface Rejection {
  name: string;
  url: string;
  reason: string;
  kind?: string;
}

export function verificationLabel(checked: number, passed: number) {
  return '已核验 '+checked+' 个链接 · '+passed+' 个通过';
}

export function verificationSummary(check?: Verification | null): SearchLine[] {
  if (!check) return [];
  const {sources=0, jobs=0, notices=0, duplicates=0} = check.byOutcome ?? {};
  const {added=0, updated=0, active=0, unconfirmed=0} = check.jobWrites ?? {};
  const breakdown = ['来源链接 '+sources,'岗位链接 '+jobs,'公告链接 '+notices,'重复链接 '+duplicates];
  if (check.knownDuplicates) breakdown.push('已有来源未重核 '+check.knownDuplicates);
  const lines: SearchLine[] = [verificationLabel(check.checked, check.passed), breakdown];
  if (added || updated) {
    const writes = ['岗位入库：新增 '+added+' 条','更新 '+updated+' 条'];
    if (active || unconfirmed) writes.push('确认在招 '+active+' 条','招聘状态未确认 '+unconfirmed+' 条');
    lines.push(writes);
  }
  return lines;
}

export function mountSourceSearchMetrics(host: HTMLElement, lines: readonly SearchLine[]) {
  return mountRows(host, lines, (line, index) => typeof line === 'string'
    ? <p key={index}>{line}</p>
    : <p key={index} className="source-search-metrics">
        {line.map((metric,i) => <span key={i}>{metric}</span>)}
      </p>);
}

export function sourceLinkHref(value: string) {
  try {
    const target = new URL(value);
    if (['http:', 'https:'].includes(target.protocol) && !target.username && !target.password) {
      return target.href;
    }
  } catch {
    // Invalid addresses still appear as text in the verification results.
  }
}

const kinds: Record<string,string> = {source:'来源候选',job:'岗位候选'};

export function mountVerificationFailures(host: HTMLUListElement, rows: readonly Rejection[], reasons: Readonly<Record<string,string>>) {
  return mountRows(host, rows, ({kind, reason, url, name}, index) => {
    const href = reason !== 'invalidAddress' && sourceLinkHref(url);
    return <li key={index}>
      <div className="source-verification-heading">
        <strong>{name}</strong>
        <span className="source-verification-kind">{kinds[kind ?? ''] ?? '招聘链接'}</span>
      </div>
      <p className="source-result-url">{href
        ? <a className="workbench-text-link" href={href} title={url} target="_blank" rel="noopener noreferrer"><span>{url}</span></a>
        : <span title={url}>{url}</span>}</p>
      <p className="source-verification-reason">{reasons[reason] ?? reasons.noEvidence}</p>
    </li>;
  });
}
