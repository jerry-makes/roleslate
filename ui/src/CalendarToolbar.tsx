import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';

const categories = {all:'全部', interview:'面试', assessment:'笔试', todo:'待办'};
const statuses = {all:'全部状态', pending:'待完成', completed:'已完成', soon:'未来 7 天'};
type Category = keyof typeof categories;
type View = 'month' | 'list' | 'undated';
type GroupSelection<T> = (value:T, trigger:HTMLButtonElement) => void;

interface Controls {
  month: string;
  view: View;
  category: Category;
  filter: keyof typeof statuses;
  undated: number;
  shift(offset: number): void;
  today(): void;
  selectCategory: GroupSelection<Category>;
  selectView: GroupSelection<View>;
  changeStatus(select:HTMLSelectElement): void;
}

function options<K extends string>(choices: Record<K, string>, current:K,
                                   select:GroupSelection<K>, view = false) {
  return (Object.keys(choices) as K[]).map(value =>
    <button key={value} type="button" className="secondary"
      data-calendar-view={view ? value : undefined} aria-pressed={current === value}
      onClick={event => select(value, event.currentTarget)}>{choices[value]}</button>);
}

function Filters({controls}: {controls:Controls}) {
  return <>
    <nav className="calendar-a-types" aria-label="日程类型">
      {options(categories, controls.category, controls.selectCategory)}
    </nav>
    <label>完成状态<select aria-label="完成状态" ref={select => {
      // The shared picker wraps this node and emits a native change event.
      if (!select) return;
      select.value = controls.filter;
      select.onchange = () => controls.changeStatus(select);
    }}>
      {Object.entries(statuses).map(([value, title]) =>
        <option value={value} key={value}>{title}</option>)}
    </select></label>
  </>;
}

export function mountCalendarToolbar(toolbar:HTMLElement, filterBar:HTMLElement, controls:Controls) {
  const root = createRoot(toolbar);
  const views = {month:'月历', list:'全部安排', undated:'时间未定（' + controls.undated + '）'};
  const display = (month:string, view:View) => flushSync(() => root.render(<>
    <div className="calendar-a-month-tools">
      <h3>{month.replace('-', ' 年 ') + ' 月'}</h3>
      <button type="button" className="secondary" aria-label="上个月" onClick={() => controls.shift(-1)}>‹</button>
      <button type="button" className="secondary" aria-label="下个月" onClick={() => controls.shift(1)}>›</button>
      <button type="button" className="secondary" onClick={controls.today}>今天</button>
    </div>
    <div className="calendar-a-view-tools">
      {options(views, view, controls.selectView, true)}
    </div>
  </>));
  display(controls.month, controls.view);
  const releaseFilters = mountView(filterBar, <Filters controls={controls}/>);
  return {
    showMonth(month:string) { display(month, 'month'); },
    release() { releaseFilters(); root.unmount(); },
  };
}
