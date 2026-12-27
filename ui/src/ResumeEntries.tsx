import {createRef, useImperativeHandle, useReducer} from 'react';
import type {ReactNode, Ref} from 'react';
import {flushSync} from 'react-dom';

type Summary = {
  title?: string; body?: string; details?: {role?: string; start?: string};
  name?: string; description?: string; issuer?: string; date?: string;
};
interface CopyProps {
  section: string;
  item: Summary;
  manual: boolean;
  ref: Ref<() => void>;
}

// Both input events and the separate month picker update the mutable draft.
// Refresh this read-only copy without remounting the controls or moving focus.
function AssetCopy({section, item, manual, ref}: CopyProps) {
  const [, update] = useReducer(n => n + 1, 0);
  useImperativeHandle(ref, () => update, [update]);
  const title = manual ? item.title : item.name;
  const detail = manual ? item.body : item.description;
  const issuer = manual ? item.details?.role : item.issuer;
  const date = manual ? item.details?.start : item.date;
  const info = section === 'certificates' ? [issuer, date].filter(Boolean).join(' · ') : '';
  if (!title && !info && !detail) return <strong>{section === 'skills' ? '技能名称' : '证书或荣誉名称'}</strong>;
  return <>
    {title && <strong>{title}</strong>}
    {info && <span>{info}</span>}
    {detail && (title ? <span>{detail}</span> : <strong>{detail}</strong>)}
  </>;
}

export function createAssetCopy(add: (target: HTMLElement, content: ReactNode) => void,
  target: HTMLElement, section: string, item: Summary, manual: boolean) {
  const ref = createRef<() => void>();
  add(target, <AssetCopy section={section} item={item} manual={manual} ref={ref} />);
  return () => { if (ref.current) flushSync(ref.current); };
}

interface Bullet {
  id: string;
  text: string;
  evidenceIds: string[];
  edited?: boolean;
}

export function editedExperienceBullets(value: string, previous: Bullet[]): Bullet[] {
  if (!value.trim()) return [];
  // Preserve blank lines, and fold overflow into the final supported bullet.
  const lines = value.split('\n');
  const paragraphs: string[] = [];
  let start = 0;
  for (let end = 0; end < lines.length && paragraphs.length < 100; end++) {
    if (!lines[end].trim()) continue;
    paragraphs.push(lines.slice(start, end + 1).join('\n'));
    start = end + 1;
  }
  if (start < lines.length) paragraphs[paragraphs.length - 1] += '\n' + lines.slice(start).join('\n');

  // Consume identical lines one at a time so each keeps its own source IDs.
  const available = [...previous];
  return paragraphs.map(text => {
    const index = available.findIndex(bullet => bullet.text === text);
    if (index >= 0) return available.splice(index, 1)[0];
    return {id: crypto.randomUUID(), text, evidenceIds: [], edited: true};
  });
}

type Entry = {id?: string; experienceId?: string};
type Collection = 'manualEntries' | 'skills' | 'certificates' | 'experiences';
type Presentation = {entryOrder?: Record<string, string[]>};
type Draft = Record<Collection, Entry[]> & {presentation: Presentation; basics: {education?: Entry[]}};
type Move = 'preview' | 'cancel' | 'commit';

export function entryToken(card: HTMLElement) {
  const {manualId, sourceId, experienceId} = card.dataset;
  return manualId ? 'm:' + manualId : 'r:' + (sourceId ?? experienceId);
}

export function numberEntries(cards: HTMLElement[]) {
  cards.forEach((card, index) => {
    const title = card.querySelector('.resume-entry-heading h3');
    if (title && !card.dataset.experienceId) {
      title.textContent = title.textContent.replace(/^第 \d+ 段/, '第 ' + (index + 1) + ' 段');
    }
  });
}

export function createEntryController(doc: Draft, items: WeakMap<HTMLElement, Entry>,
  previewOrder: ((draft: Draft | null) => void) | undefined, changed: () => void) {
  const get = (card: HTMLElement) => items.get(card)!;
  const presentation = doc.presentation;
  return (cards: HTMLElement[], phase: Move) => {
    numberEntries(cards);
    if (phase === 'cancel') {
      previewOrder?.(null);
      return;
    }
    const key = cards[0].closest<HTMLElement>('.resume-module')!.dataset.module!;
    const next = {...doc, presentation: {...presentation}};
    if (key === 'education') {
      next.basics = {...doc.basics, education: cards.map(get)};
    } else {
      const fields: Collection[] = ['manualEntries', key === 'skills' || key === 'certificates' ? key : 'experiences'];
      // Only replace slots owned by this module, retaining unrelated items.
      for (const field of fields) {
        const rows = cards.filter(card => !!card.dataset.manualId === (field === 'manualEntries')).map(get);
        if (!rows.length) continue;
        const moved = new Set(rows);
        let index = 0;
        next[field] = doc[field].map(item => moved.has(item) ? rows[index++] : item);
      }
      const mixed = cards.some(card => card.dataset.manualId) && cards.some(card => !card.dataset.manualId);
      if (mixed || presentation.entryOrder?.[key]) {
        next.presentation.entryOrder = {...presentation.entryOrder, [key]: cards.map(entryToken)};
      }
    }
    if (phase === 'preview') {
      previewOrder?.(next);
      return;
    }
    Object.assign(presentation, next.presentation);
    Object.assign(doc, next, {presentation});
    previewOrder?.(null);
    changed();
  };
}
