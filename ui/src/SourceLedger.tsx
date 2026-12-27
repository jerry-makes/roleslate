import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {CSSProperties} from 'react';
import type {SourceRow as Row} from './SourceTable';

const groups = [['all','来源'],['enabled','启用'],['disabled','停用'],['action','需要处理']] as const;
const categories = [['all','全部来源'],['ai','AI 检索来源']] as const;
type Scope = typeof groups[number][0] | 'removed';
type Category = typeof categories[number][0];

interface Options {
  root: HTMLElement;
  stats: HTMLElement;
  categoryNav: HTMLElement;
  search: HTMLInputElement;
  removed: HTMLButtonElement;
  matchesSourceScope: (row: Row, scope: Scope) => boolean;
  onFilter: () => void;
  onCategoryChange?: (buttons: HTMLButtonElement[], apply: () => void) => void;
  updateGlyphs: () => void;
  showHelp: (button: HTMLButtonElement) => void;
}

interface Controls {
  scope: Scope;
  offset?: number;
  counts: string[];
  choose: (scope: Scope) => void;
}

function Counters({scope, offset, counts, choose}: Controls) {
  const focus = scope === 'removed' ? 'all' : scope;
  const style = offset === undefined ? undefined : {'--source-ledger-shift': offset * 100 + '%'} as CSSProperties;
  return <>
    <span className="source-ledger-selection" aria-hidden="true" style={style}/>
    {groups.map(([key, label], index) => <button type="button" key={key} className="secondary"
      aria-pressed={key === scope} tabIndex={key === focus ? 0 : -1} onClick={() => choose(key)}>
      <span>{label}</span><strong>{counts[index]}</strong>
    </button>)}
  </>;
}

function Categories({current, choose}: {current: Category; choose: (category: Category) => void}) {
  return <>{categories.map(([key,label]) => <div key={key}>
    <button type="button" className="secondary small mixed-classification" aria-pressed={key === current}
      aria-controls="source-ledger-scroll" onClick={() => choose(key)}>{label}</button>
  </div>)}</>;
}

// Both strips are part of the same page. Commit them together before the native
// transition measures the destination colours or the list moves its focus.
export function mountSourceLedger({root, stats, categoryNav, search, removed, matchesSourceScope,
  onFilter, onCategoryChange, showHelp, updateGlyphs}: Options) {
  const host = createRoot(stats);
  let selected: Scope = 'all';
  let category: Category = 'all';
  let offset: number | undefined;
  let counts: string[] = groups.map(() => '−');
  const matchesCategory = (row: Row) => category !== 'ai' || row.dataset.sourceKind === 'ai';

  function paint() {
    flushSync(() => host.render(<>
      <Counters scope={selected} offset={offset} counts={counts} choose={switchScope}/>
      {createPortal(<Categories current={category} choose={selectCategory}/>, categoryNav)}
    </>));
  }
  function readCounts() {
    const rows = [...root.querySelectorAll<Row>('#discovery-list>tr[data-source-id]')].filter(matchesCategory);
    return groups.map(([scope]) => String(rows.filter(row => matchesSourceScope(row,scope)).length));
  }
  function switchScope(scope: Scope) {
    if (scope !== selected && onCategoryChange) onCategoryChange([], () => select(scope));
    else select(scope);
  }
  function select(scope: Scope) {
    selected = scope;
    const index = groups.findIndex(([key]) => key === scope);
    stats.toggleAttribute('data-selection-hidden', index < 0);
    if (index >= 0) offset = index;
    removed.setAttribute('aria-pressed', String(scope === 'removed'));
    paint();
    onFilter();
  }
  function selectCategory(value: Category) {
    if (!categories.some(([key]) => key === value)) return;
    const apply = () => {
      category = value;
      counts = readCounts();
      select('all');
    };
    if ((category !== value || selected !== 'all') && onCategoryChange) onCategoryChange(categoryButtons, apply);
    else apply();
  }

  paint();
  const buttons = [...stats.querySelectorAll('button')];
  const categoryButtons = [...categoryNav.querySelectorAll('button')];
  showHelp(categoryButtons[1]);
  removed.setAttribute('aria-pressed','false');
  removed.onclick = () => switchScope(selected === 'removed' ? 'all' : 'removed');
  stats.addEventListener('keydown', event => {
    const at = buttons.findIndex(button => button === event.target);
    if (at < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    const length = buttons.length;
    const positions: Record<string, number> = {
      ArrowLeft:(at + length - 1) % length, ArrowRight:(at + 1) % length, Home:0, End:length - 1
    };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    const next = positions[event.key];
    switchScope(groups[next][0]);
    buttons[next].focus({preventScroll:true});
  });

  return {
    get filter() { return selected; },
    get category() { return category; },
    select, selectCategory,
    matches: (row: Row) => matchesCategory(row) && matchesSourceScope(row, selected),
    clear(scope: Scope) {
      search.value = '';
      select(scope);
      search.focus({preventScroll:true});
    },
    activeControl: () => buttons[groups.findIndex(([key]) => key === selected)] ?? removed,
    update() {
      const next = readCounts();
      if (!next.every((value, i) => value === counts[i])) {
        counts = next;
        paint();
      }
      updateGlyphs();
    }
  };
}
