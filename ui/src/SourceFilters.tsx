import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {createRef, type ReactNode} from 'react';

function MatchMode({value, children}: {value: 'all'|'any'; children: string}) {
  return <label><input type="radio" name="matchMode" value={value}/><span>{children}</span></label>;
}

function Criterion({name, title, fields, children}: {
  name:'recent'|'deadline'|'region'; title:string; fields:string[]; children: ReactNode;
}) {
  return <div>
    <label>
      <input type="checkbox" id={'source-ai-'+name+'-enabled'}
        aria-controls={fields.map(s=>'source-ai-'+s).join(' ')} />
      <span>{title}</span>
    </label>
    {children}
  </div>;
}

function Days({id,label}: {id:string; label:string}) {
  return <input id={'source-ai-'+id} inputMode="numeric" placeholder="留空不限" aria-label={label} />;
}

// Mount once. The native form and the existing select enhancer continue to own
// focus, select options, custom validity, and the editable values between reads.
export function mountSourceFilters(form: HTMLFormElement) {
  const host = document.createElement('div');
  host.className='source-evidence-filters';
  form.append(host);
  const disclosure = createRef<HTMLButtonElement>();
  const filterHelp = createRef<HTMLButtonElement>();
  const summary = createRef<HTMLSpanElement>();
  const filterBody = createRef<HTMLDivElement>();
  const root = createRoot(host);
  flushSync(() => root.render(<>
    <div className="source-filter-top">
      <button ref={disclosure} type="button" id="source-ai-filter-toggle" aria-controls="source-ai-filter-body">筛选条件</button>
      <input type="checkbox" id="source-ai-filters-enabled" role="switch" aria-label="启用筛选条件" />
      <span ref={summary} className="source-filter-summary" />
    </div>
    <div ref={filterBody} id="source-ai-filter-body">
      <div className="source-match-modes" role="radiogroup" aria-label="匹配方式">
        <div>
          <MatchMode value="all">符合所有条件</MatchMode>
          <button ref={filterHelp} type="button" className="source-filter-warning" aria-label="严格筛选说明">!</button>
        </div>
        <MatchMode value="any">符合其中之一</MatchMode>
      </div>
      <div className="source-filter-fields">
        <Criterion name="recent" title="近几天发布" fields={['recent-days']}>
          <Days id="recent-days" label="最近发布天数" />
        </Criterion>
        <Criterion name="deadline" title="几天内截止" fields={['deadline-days']}>
          <Days id="deadline-days" label="几天内截止" />
        </Criterion>
        <Criterion name="region" title="地区" fields={['province','city']}>
          <div className="source-filter-area">
            <select id="source-ai-province" aria-label="省份" data-menu-min-width="156" />
            <select id="source-ai-city" aria-label="城市" data-menu-min-width="156" data-requires-selection="source-ai-province" />
          </div>
        </Criterion>
      </div>
    </div>
  </>));
  const field = (name:string) => host.querySelector<HTMLInputElement>('#source-ai-'+name)!;
  const mode = (value:string) => host.querySelector<HTMLInputElement>('input[name=matchMode][value='+value+']')!;
  const matchAll=mode('all');
  matchAll.checked=true;
  return {
    summary:summary.current!, disclosure:disclosure.current!, filterHelp:filterHelp.current!, filterBody:filterBody.current!,
    matchAll,matchAny:mode('any'),enabled:field('filters-enabled'),
    recentEnabled:field('recent-enabled'),deadlineEnabled:field('deadline-enabled'),regionEnabled:field('region-enabled'),
    recentDays:field('recent-days'),deadline:field('deadline-days'),
    province:host.querySelector<HTMLSelectElement>('#source-ai-province')!,
    city:host.querySelector<HTMLSelectElement>('#source-ai-city')!,
  };
}
