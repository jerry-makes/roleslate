import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

export type Pair = readonly [string | number, string];
export type Group = {label: string; options: readonly Pair[]};
export interface ChoiceConfig {
  label: string;
  options: readonly Pair[];
  selected?: readonly (number | string)[];
  multiple?: boolean;
  groups?: readonly Group[];
  backLabel?: string;
  onChange?: () => void;
  typeahead?: Readonly<Record<string,string>>;
}

type Row = {kind: 'group'; group: Group} | {kind:'back'; label: string}
  | {kind: 'choice'; value: string; label: string};
export interface Item {
  option: HTMLElement;
  control: HTMLInputElement | HTMLButtonElement;
  input?: HTMLInputElement;
  key?: string;
}

interface Actions {
  enter(group: Group): void;
  back(): void;
  choose(item: Item, key: string): void;
}

function ChoiceRow({row, multiple}: {row: Row; multiple: boolean}) {
  if (row.kind === 'group') return <button type="button" role="option">{row.group.label}</button>;
  if (row.kind === 'back') return <button type="button" aria-label={row.label}>‹ {row.label}</button>;
  if (!multiple) return (
    <button role="option" aria-label={row.label} type="button"><span>{row.label}</span></button>
  );
  return <label role="option" aria-label={row.label}>
    <input type="checkbox" value={row.value} aria-label={row.label}/>
    <span>{row.label}</span>
  </label>;
}

// Keep the popover and focus owner alive while a province or category is open.
// Build each option page synchronously so the keyboard controller can point
// to the new native input before the next key or composition event arrives.
export function createChoiceRows(panel: HTMLElement, config: ChoiceConfig) {
  const {groups, options, multiple = false, backLabel = '返回省份'} = config;
  const root = createRoot(panel);
  let generation = 0;
  return function draw(group: Group | null, actions: Actions): Item[] {
    if (panel.contains(document.activeElement)) panel.focus({preventScroll: true});
    const rows: Row[] = [];
    if (groups && !group) {
      for (const entry of groups) rows.push({kind: 'group', group: entry});
    } else {
      if (group) rows.push({kind: 'back', label: backLabel});
      for (const [value, label] of group ? group.options : options)
        rows.push({kind: 'choice', value: String(value), label});
    }
    ++generation;
    flushSync(() => root.render(rows.map((row, i) =>
      <ChoiceRow key={generation + ':' + i} row={row} multiple={multiple}/>
    )));
    return rows.map((row, i): Item => {
      const option = panel.children[i] as HTMLElement;
      if (row.kind !== 'choice') {
        const control = option as HTMLButtonElement;
        control.onclick = row.kind === 'group' ? () => actions.enter(row.group) : actions.back;
        return {option, control};
      }
      const input = multiple ? option.querySelector('input')! : undefined;
      const control = input ?? option as HTMLButtonElement;
      const item = {option, input, control, key: row.value};
      // Keep the original change event on the native checkbox. The trigger's
      // bubbling change follows the form's draft update, including Space.
      control.addEventListener(multiple ? 'change' : 'click', () => actions.choose(item, row.value));
      return item;
    });
  };
}
