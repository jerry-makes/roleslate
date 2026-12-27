import type {DocumentVersion as Version} from '../../app/experience-document.mjs';
import type {ExperienceDraft} from './ExperienceEditor';
import {DirectoryIcon} from './ExperienceDirectory';
import {OrganizationRows, type ReadProposals} from './OrganizationRows';
import {mountView} from './mount-rows';

interface Evidence {
  id: string;
  experienceId: string;
  text: string;
  state?: string;
  origin?: string;
  resumeReviewState?: string;
  organizationSourceId?: string;
  organizationOriginalText?: string;
  organizationQuote?: string;
  sourceQuote?: string;
  question?: string;
}
interface RecordData {
  id: string;
  title: string;
  resumeDetailSources?: Record<string, {organizationSourceId?: string}>;
  documentSources?: {at: string; text: string}[];
  documentHistory?: Version[];
}
type Detail = {
  details?: Awaited<ReturnType<ReadProposals>> | null;
  tab: 'content' | 'source' | 'history';
  record: RecordData;
  fields: {key: string; label: string; value: string}[];
  facts: Evidence[];
  visible: Evidence[];
  evidence: Evidence[];
  points: (text: string) => string[];
};

function Empty({edit}: {edit?: boolean}) {
  return <div className="book-empty">
    <DirectoryIcon name="file"/>
    <h3>{edit ? '还没有经历内容' : '尚无来源记录'}</h3>
    {edit && <button type="button" className="secondary" data-book-action="edit">补充经历</button>}
  </div>;
}

function Points({lines}: {lines: string[]}) {
  return <ul className="book-points">{lines.map((line,i) => <li key={i}>{line}</li>)}</ul>;
}

function Content({record,fields,visible,points}: Detail) {
  return <article className="book-sheet">
    <h3>{record.title}</h3>
    <dl className="book-meta">{fields.map(({key,label,value}) =>
      <div key={key}><dt>{label}</dt><dd>{key === 'start' || key === 'end'
        ? value.replace(/(\d{4})-(\d{2})/,'$1.$2') : value}</dd></div>)}</dl>
    {(visible.length > 0 || !fields.length) && <div className="book-prose">
      {visible.length ? visible.map(f => <section key={f.id}>
        {(f.state === 'pending' || f.resumeReviewState === 'needs_review') && <span className="book-review">需核对</span>}
        <Points lines={points(f.text)}/>
      </section>) : <Empty edit/>}
    </div>}
  </article>;
}

const labels = {all:'全部',user:'用户补充',resume:'简历来源',organized:'AI 整理后确认',unknown:'来源未标注',review:'待核对来源'};
function provenance(fact: Evidence): keyof typeof labels {
  if (fact.organizationSourceId) return 'organized';
  if (fact.origin === 'user_provided') return 'user';
  if (fact.origin === 'resume') return 'resume';
  return fact.origin === 'needs_confirmation' ? 'review' : 'unknown';
}

function Sources({record,facts,evidence,details}: Detail) {
  const ids = new Set<string>();
  for (const f of evidence) {
    if (f.experienceId === record.id && f.organizationSourceId) ids.add(f.organizationSourceId);
  }
  for (const field of Object.values(record.resumeDetailSources ?? {})) {
    if (field.organizationSourceId) ids.add(field.organizationSourceId);
  }
  const kinds = new Set<string>(facts.map(provenance));
  if (Object.values(record.resumeDetailSources ?? {}).some(s => s?.organizationSourceId)) kinds.add('organized');
  const originals = record.documentSources ?? [];
  return <article className="book-sheet book-record-sources">
    <h3>原文与来源</h3>
    {kinds.size > 0 && <div className="book-choices" role="group" aria-label="筛选引文来源">
      {Object.entries(labels).filter(([key]) => key === 'all' || kinds.has(key)).map(([key,label]) =>
        <button key={key} type="button" className="" data-book-action="source-kind" data-kind={key}
          aria-pressed={key === 'all'}>{label}</button>)}
    </div>}
    <div className="book-full-sources" data-evidence-kind="organized">
      <OrganizationRows view="source" ids={ids} details={details ?? null}/>
    </div>
    {originals.map((s,i) => <section key={i} className="book-source" data-evidence-kind="original">
      <span className="book-caption">{'原始输入时间：'+new Date(s.at).toLocaleString()}</span>
      <blockquote>{s.text}</blockquote>
    </section>)}
    {facts.map(f => {
      const kind = provenance(f);
      return <section key={f.id} className="book-source" data-evidence-kind={kind}>
        <span className="book-caption">{labels[kind]}</span>
        <blockquote>{f.organizationOriginalText ?? f.organizationQuote ?? f.sourceQuote ?? f.text}</blockquote>
        {f.question && <p className="book-review">{f.question}</p>}
      </section>;
    })}
    {!originals.length && !facts.length && !kinds.has('organized') && <Empty/>}
  </article>;
}

function versionFacts(version:Version,evidence:Evidence[]) {
  return (version.evidenceIds??[])
    .map(id=>evidence.find(f=>f.id===id))
    .filter((fact):fact is Evidence=>!!fact);
}

type VersionView = {
  opener: HTMLButtonElement;
  version: Version;
  evidence: () => Evidence[];
  points: Detail['points'];
  begin: () => Promise<ExperienceDraft>;
  refresh: () => void;
  removeSurface: (dialog:HTMLDialogElement)=>Promise<boolean>;
};

export function openExperienceVersion({opener,version,evidence,points,begin,refresh,removeSurface}:VersionView) {
  const dialog=document.createElement('dialog');
  dialog.className='profile-a-dialog book-raw-dialog';
  dialog.setAttribute('aria-label','保留的经历版本');
  async function restore() {
    dialog.close();
    // Start with the live editor's own clean baseline. A restore is still a draft.
    const draft=await begin();
    draft.title=version.title;
    draft.kind=version.kind??draft.kind;
    draft.details={...Object.fromEntries(Object.keys(draft.details).map(k=>[k,''])),...version.details};
    draft.content=versionFacts(version,evidence()).map(f=>f.text).join('\n');
    refresh();
  }
  const release=mountView(dialog,<>
    <header className="dialog-head"><h2 tabIndex={-1} ref={heading=>{if(heading)heading.autofocus=true;}}>{version.title}</h2></header>
    <div className="dialog-body">
      {versionFacts(version,evidence()).map((fact,i)=><Points key={i} lines={points(fact.text)}/>)}
    </div>
    <footer className="dialog-footer">
      <button type="button" onClick={()=>dialog.close()}>关闭</button>
      <button type="button" className="primary" onClick={restore}>恢复为编辑草稿</button>
    </footer>
  </>);
  document.body.append(dialog);
  dialog.showModal();
  dialog.onclose=()=>{
    void removeSurface(dialog).then(removed=>{if(removed)release();});
    if (opener.isConnected) opener.focus();
  };
}

function History({record,evidence,points,details}: Detail) {
  const inactive = evidence.filter(f => f.experienceId === record.id && f.state === 'inactive');
  return <article className="book-sheet">
    <h3>保留的修改记录</h3>
    <div data-organization-edits="">
      <OrganizationRows view="history" id={record.id} points={points} details={details ?? null}
        otherHistory={inactive.length > 0 || !!record.documentHistory?.some(v => v.action === 'edited')}/>
    </div>
    {record.documentHistory?.map((version,index) => {
      const ids = version.evidenceIds ?? [];
      if (version.action !== 'edited' && !(version.action == null && ids.some(id => inactive.some(f => f.id === id)))) return null;
      return <section key={index} className="book-history">
        <div className="book-version-head">
          <strong>编辑前版本</strong>
          <time>{new Date(version.at).toLocaleString()}</time>
          <button type="button" className="" data-book-action="history-version" data-index={index}>查看版本</button>
        </div>
        <p>{version.title}</p>
        {versionFacts(version,evidence).map((fact,i)=><Points key={i} lines={points(fact.text)}/>)}
      </section>;
    })}
    {inactive.length > 0 && <section>
      <h4>已替换或移出的原始记录</h4>
      {inactive.map(f => <Points key={f.id} lines={points(f.text)}/>)}
    </section>}
  </article>;
}

const tabs = [['content','内容'],['source','来源'],['history','历史']] as const;
export function mountExperienceDetail(host: HTMLElement, detail: Detail) {
  const Sheet = {content: Content, source: Sources, history: History}[detail.tab];
  return mountView(host, <>
    <nav className="book-tabs" aria-label="经历详情">{tabs.map(([key,label]) =>
      <button key={key} type="button" className={detail.tab === key ? 'selected' : ''}
        data-book-action="tab" data-tab={key} aria-pressed={detail.tab === key}>{label}</button>)}</nav>
    {Sheet && <Sheet {...detail}/>}
  </>);
}
