import {useEffect, useState, type ReactNode} from 'react';
import {DirectoryIcon} from './ExperienceDirectory';
import {mountView} from './mount-rows';

type Proposal = {
  id: string;
  status: 'pending' | 'applied' | 'undone';
  createdAt: string;
  appliedAt?: string;
  created?: {
    experiences?: {id: string}[];
    metadataUpdates?: {experienceId: string}[];
    facts?: {experienceId: string; text: string}[];
  };
};

export type ReadProposals = () => Promise<{proposals: Proposal[]}>;
type Screen = (
  | {view:'archive'; load: ReadProposals}
  | {view:'source'; details: Awaited<ReturnType<ReadProposals>> | null; ids:Set<string>}
  | {view:'history'; details: Awaited<ReturnType<ReadProposals>> | null; id:string; otherHistory:boolean; points:(text:string)=>string[]}
);

const labels = {pending:'待确认整理', applied:'已加入经历', undone:'已撤销加入'};

function blank(label: string) {
  return <div className="book-empty"><DirectoryIcon name="file"/><h3>{label}</h3></div>;
}

function historyRows(proposals: Proposal[], {id, otherHistory, points}: Extract<Screen,{view:'history'}>) {
  const rows: ReactNode[] = [];
  for (const {id:key, created, status, appliedAt} of proposals) {
    if (!created || (status !== 'applied' && status !== 'undone')) continue;
    if (created.experiences?.some(e => e.id === id)) continue;
    const entries = (created.facts ?? []).filter(f => f.experienceId === id);
    if (!entries.length && !created.metadataUpdates?.some(change => change.experienceId === id)) continue;
    rows.push(<section key={key} className="book-history">
      {appliedAt ? <time>{new Date(appliedAt).toLocaleString()}</time> : null}
      <strong>{status === 'undone' ? '已撤销补充' : '补充经历'}</strong>
      {entries.map(({text},i) => <ul key={i} className="book-points">
        {points(text).map((point,j) => <li key={j}>{point}</li>)}
      </ul>)}
    </section>);
  }
  return !rows.length && !otherHistory ? blank('还没有修改记录') : rows;
}

function sourceRows(proposals: Proposal[], screen: Exclude<Screen,{view:'history'}>) {
  const archive = screen.view === 'archive';
  const items = archive ? proposals : proposals.filter(p => screen.ids.has(p.id));
  if (archive && !items.length) return blank('还没有整理记录');
  return items.map(({id, status, createdAt, appliedAt}) => {
    const view = <button type="button" className="" data-book-action="organization-raw" data-id={id}>查看原文</button>;
    return <section key={id} className={archive ? 'book-source book-archive-row' : 'book-source'}>
      <div className={archive ? undefined : 'book-source-meta'}>
        <strong>{labels[status]}</strong>
        <p className="book-caption">{new Date(appliedAt ?? createdAt).toLocaleString()}</p>
      </div>
      {archive ? <div className="book-row-actions">
        {view}
        {status === 'applied' && <button type="button" className="small" data-book-action="organization-undo" data-id={id}>撤销此次加入</button>}
      </div> : view}
    </section>;
  });
}

// The controller resolves detail tabs before switching. Only the archive
// owns an asynchronous read, scoped to the lifetime of the current screen.
export function OrganizationRows(screen: Screen) {
  if (screen.view === 'archive') return <ArchiveRows {...screen}/>;
  if (!screen.details) return screen.view === 'history' ? '修改记录暂时无法读取' :
    <p className="book-caption">整理来源暂时无法读取</p>;
  const {proposals} = screen.details;
  return screen.view === 'history' ? historyRows(proposals, screen) : sourceRows(proposals, screen);
}

function ArchiveRows(screen: Extract<Screen,{view:'archive'}>) {
  const [rows, setRows] = useState<ReactNode>(null);
  useEffect(() => {
    let active = true;
    void screen.load().then(({proposals}) => {
      if (active) setRows(sourceRows(proposals, screen));
    }).catch(() => {
      if (active) setRows(<p className="book-caption">整理来源暂时无法读取</p>);
    });
    return () => { active = false; };
  }, [screen]);
  return rows;
}

export function mountOrganizationArchive(host: HTMLElement, load: ReadProposals) {
  return mountView(host, <OrganizationRows view="archive" load={load}/>);
}
