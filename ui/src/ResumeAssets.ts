import type {createResumeFields, Asset, Entry} from './ResumeFields';

type Section = 'skills' | 'certificates';
type Reference = Asset & {id: string};
type Item = Entry | Reference;
type Document = Record<Section, Reference[]> & {
  presentation: {hiddenSkillIds: string[]};
};
interface RowHost {
  doc: Document;
  form: Pick<ReturnType<typeof createResumeFields>, 'assetCopy' | 'asset'>;
  items: WeakMap<HTMLElement, Item>;
  editingAssets: ReadonlySet<string>;
  editingId?: string;
  readonly: boolean;
  independent: boolean;
  act(parent: HTMLElement, label: string, onClick: () => void): HTMLButtonElement;
  revealResumeArea(panel: HTMLElement, options: {
    heading: HTMLElement; focus: HTMLInputElement | null; duration: number;
  }): void;
  rerender(): void;
}

function block(parent: HTMLElement, name: string) {
  const element = document.createElement('div');
  element.className = name;
  parent.append(element);
  return element;
}

function isBlank(item: Entry) {
  return ![item.title, item.body, item.details?.role, item.details?.start].some(Boolean);
}

// The sortable parent owns the row. React mounts the copy and form inside it,
// so moving a row never tears down the active input or its month picker.
export function createAssetRows(host: RowHost) {
  const {doc, form, items, act, rerender, independent, readonly} = host;
  const presentation = doc.presentation;

  function removeReference(section: Section, item: Reference) {
    doc[section] = doc[section].filter(other => other !== item);
    if (independent && section === 'skills') {
      presentation.hiddenSkillIds = presentation.hiddenSkillIds.filter(id => id !== item.id);
    }
    rerender();
  }

  return function assetRow(parent: HTMLElement, section: Section,
    ...[item, manual]: [Entry, true] | [Reference, false]) {
    const row = block(parent, 'resume-asset ' + (manual ? 'resume-item' : 'resume-selected-fact'));
    const main = block(row, 'resume-asset-main');
    const copy = block(main, 'resume-asset-copy');
    const actions = block(main, 'resume-asset-actions');
    const describe = form.assetCopy(copy, section, item, manual);
    items.set(row, item);
    const key = section + (manual ? ':m:' : ':r:') + item.id;
    row.dataset.assetKey = key;
    if (manual) row.dataset.manualId = item.id;
    else row.dataset.sourceId = item.id;
    if (!manual && !independent) {
      describe();
      act(actions, '移除', () => removeReference(section, item));
      return;
    }

    const fold = block(row, 'resume-asset-fold');
    const clip = block(fold, 'resume-asset-clip');
    const panel = block(clip, 'resume-asset-fields');
    const edit = act(actions, '编辑', () => {
      const open = !row.hasAttribute('data-editing');
      expand(open);
      if (open) host.revealResumeArea(panel, {heading: main, focus: panel.querySelector('input'), duration: 200});
    });
    function expand(open: boolean) {
      row.toggleAttribute('data-editing', open);
      fold.inert = !open;
      // The month picker commits directly, without a bubbling input event.
      describe();
      edit.textContent = open ? '收起' : '编辑';
      edit.setAttribute('aria-expanded', String(open));
    }
    panel.addEventListener('input', describe);
    if (!manual) {
      form.asset(panel, section, item);
      act(actions, '移除', () => removeReference(section, item));
    }
    const editing = host.editingAssets.has(key) || (manual && (item.id === host.editingId || isBlank(item)));
    expand(!readonly && editing);
    return {panel, actions};
  };
}
