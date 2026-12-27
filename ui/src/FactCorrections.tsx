import type {FactChanges} from '../../app/role-contract';
import type {FactRow} from '../../app/profile-fact-corrections.mjs';
import {mountView} from './mount-rows';

// Keep the first position and the last revision of each id. Retained rows
// are independent citations, so their multiplicity is significant.
function unique(rows: FactRow[]) {
  return [...new Map(rows.map(row => [row.id, row])).values()];
}

function Quotes({rows}: {rows: FactRow[]}) {
  return rows.map((row,i) => <div className="roles-source-row" key={i}>
    <blockquote>{row.text}</blockquote>
    <a className="ui-action-link secondary small" href={'/profile?'+new URLSearchParams({experience:row.experienceId})}>
      {row.title || '查看我的经历'}
    </a>
  </div>);
}

export function FactCorrections({changes}: {changes: FactChanges}) {
  const {corrected,retained,needsReview}=changes;
  return <>
    {corrected.length>0 && <>
      <h3>已更正的经历依据</h3>
      <Quotes rows={unique(corrected.map(change=>change.current))}/>
      <details>
        <summary>查看更正前的原始依据</summary>
        <Quotes rows={unique(corrected.map(change=>change.original))}/>
      </details>
    </>}
    {retained?.length ? <>
      <h3>仍适用的经历依据</h3>
      <Quotes rows={retained}/>
    </> : null}
    {needsReview.length>0 && <>
      <h3>有经历待核实</h3>
      <p>这些记录的说法不一致，核实前不作为当前依据。</p>
      <details>
        <summary>查看待核实的原始记录</summary>
        <Quotes rows={unique(needsReview)}/>
      </details>
    </>}
  </>;
}

export function fillFactPanel(panel: HTMLElement,changes: FactChanges) {
  mountView(panel,<FactCorrections changes={changes}/>);
  return panel;
}

export function factChangePanel(parent: HTMLElement,changes?: FactChanges|null) {
  if(!changes)return null;
  const panel=document.createElement('section');
  panel.className='fact-correction-panel';
  parent.append(panel);
  return fillFactPanel(panel,changes);
}
