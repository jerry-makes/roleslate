import {Fragment, type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {searchTextParts} from '../../app/public/search-highlight.mjs';

type PickOption = (option: HTMLOptionElement) => void;

function optionRow(option: HTMLOptionElement, key: number, choose: PickOption,
                   query = '', disabled = false, cascade = false) {
  const text = option.textContent;
  const {account, model} = option.dataset;
  const title = cascade ? [account,model===text ? null : model,text].filter(Boolean).join(' · ') : undefined;
  const label = cascade ? [account,text].filter(Boolean).join(' · ') : undefined;
  // The native callback must run before bubbling reaches a panel or form.
  return (
    <button key={key} type="button" role="option" title={title} aria-label={label}
      disabled={disabled || option.disabled} aria-selected={option.selected}
      ref={control => { if (control) control.onclick = () => choose(option); }}>
      {searchTextParts(text, query, {words: true}).map((part, i) =>
        part.match ? <mark key={i} className="workbench-search-match">{part.text}</mark> : part.text)}
    </button>
  );
}

function modelRows(group: HTMLOptGroupElement, choose: PickOption) {
  const rows: ReactNode[] = [];
  let account: string | undefined;
  for (const child of group.children) {
    if (child.tagName !== 'OPTION') continue;
    const option = child as HTMLOptionElement;
    const {subgroup, owner} = option.dataset;
    if (subgroup && account !== owner) {
      rows.push(<h3 key={rows.length}>{subgroup}</h3>);
      account = owner;
    }
    if (!option.hidden) rows.push(optionRow(option, rows.length, choose, '', false, true));
  }
  return rows;
}

// Changing providers replaces the right column only. A new open rebuilds
// both columns from the current select, including the selected account.
export function mountProviderChoices(host: HTMLElement, select: HTMLSelectElement,
    choose: PickOption, reposition: () => void, chevron: () => SVGSVGElement) {
  const root = createRoot(host);
  let version = 0;
  let panel = 0;
  function render() {
    const groups = Array.from(select.querySelectorAll('optgroup'));
    const active = select.selectedOptions[0]?.closest('optgroup') ?? groups[0];
    const generation = ++version;
    function show(group?: HTMLOptGroupElement, focus = false) {
      const right = ++panel;
      flushSync(() => root.render(
        <Fragment key={generation}>
          <div className="pool-providers" role="listbox" aria-label="服务商">
            {groups.map((item,i) =>
              <button key={i} type="button" role="option" title={item.label} aria-selected={group===item}
                ref={control => {
                  if (!control) return;
                  if (!control.lastElementChild) control.append(chevron());
                  control.onclick = () => show(item, true);
                }}>{item.label}</button>
            )}
          </div>
          {group ?
            <div key={right} className="pool-models" role="listbox" aria-label={group.label+' 的模型'}>
              {modelRows(group,choose)}
            </div> : <div />}
        </Fragment>
      ));
      if (!group) return;
      reposition();
      if (focus) {
        const models = host.lastElementChild!;
        (models.querySelector<HTMLButtonElement>('[aria-selected=true]:enabled') ??
          models.querySelector<HTMLButtonElement>('button:enabled'))?.focus();
      }
    }
    show(active);
  }
  return {render,dispose() { root.unmount(); }};
}

function matchingRows(select: HTMLSelectElement, query: string, choose: PickOption) {
  const words = query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = (element: Element): element is HTMLOptionElement => {
    if (element.tagName !== 'OPTION') return false;
    const option = element as HTMLOptionElement;
    if (option.hidden) return false;
    const text = (option.textContent + ' ' + option.value).normalize('NFKC').toLocaleLowerCase();
    return words.every(word => text.includes(word));
  };

  const rows: ReactNode[] = [];
  const add = (option: HTMLOptionElement, disabled = false) =>
    rows.push(optionRow(option, rows.length, choose, query, disabled));

  for (const child of select.children) {
    if (child.tagName === 'OPTGROUP') {
      const group = child as HTMLOptGroupElement;
      const options = Array.from(group.children).filter(matches);
      if (!options.length) continue;
      rows.push(<h3 key={rows.length}>{group.label}</h3>);
      for (const option of options) add(option, group.disabled);
    } else if (matches(child)) add(child);
  }
  return rows;
}

// The select stays authoritative across form resets and live changes.
// A new list on every render preserves native focus loss on replacement.
export function mountSelectOptions(host: HTMLElement, select: HTMLSelectElement, choose: PickOption) {
  const root = createRoot(host);
  let version = 0;
  return {
    render(query = '') {
      const rows = matchingRows(select, query, choose);
      flushSync(() => root.render(<Fragment key={++version}>{rows}</Fragment>));
      return rows.length > 0;
    },
    dispose() { root.unmount(); }
  };
}
