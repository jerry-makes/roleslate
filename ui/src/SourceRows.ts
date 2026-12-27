import {add, renderSourceStatus} from './SourceStatus';
import type {Listed, Options} from './SourceStatus';
import type {SourceRow} from './SourceTable';
import type {sourceLoginAction, sourceLoginSupported} from '../../app/public/source-priority.mjs';

type Row = SourceRow & {source: Listed};
type Operation = 'toggle' | 'remove' | 'restore';
type TableMode = {pending?: boolean; automatic?: boolean};
type SyncButton = HTMLButtonElement & {startSync?: HTMLButtonElement['onclick']};
type Login = NonNullable<ReturnType<typeof sourceLoginAction>>;

interface Host {
  sourceLoginAction: typeof sourceLoginAction;
  sourceLoginSupported: typeof sourceLoginSupported;
  sourceHost(url: string): string;
  searchSourceScale(source: Listed): string;
  aiBadge(target: HTMLElement): void;
  pinned(source: Listed): boolean;
  togglePin(control: HTMLButtonElement, source: Listed): void;
  showSourceDetails(source: Listed): void;
  platformAction(source: Listed, operation: Login['operation']): void;
  refreshAI(ids: string[]): void;
  start(source: Listed, automatic: boolean): void;
  manageSource(source: Listed, operation: Operation, automatic: boolean): void;
  sourceJobsLink(parent: HTMLElement, source: Listed): void;
  decorate(row: Row): void;
  status(source: Listed, automatic: boolean): Omit<Options, 'automatic' | 'pending'>;
  recordNew(source: Listed): boolean;
  observeResult(source: Listed): void;
}

// Sync and bulk-selection handlers update these native controls while sorting.
// Keep the node, onclick field and startSync slot owned by the ledger.
function button(parent: HTMLElement, label: string, action: () => void) {
  const control = add(parent, 'button', label);
  control.type = 'button';
  control.className = 'secondary';
  control.onclick = action;
  return control;
}

function outside(parent: HTMLElement, text: string, url: string, name?: string) {
  const link = add(parent, 'a', text);
  if (name !== undefined) {
    link.className = 'workbench-text-link';
    link.setAttribute('aria-label', '打开' + name + '招聘入口：' + url);
  }
  link.href = url;
  if (name !== undefined) link.title = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function controlState(control: HTMLButtonElement, value: boolean | undefined) {
  control.dataset.baseDisabled = String(value);
  control.disabled = control.dataset.baseDisabled === 'true';
}

function rowActions(host: Host, parent: HTMLElement, source: Listed, {pending, automatic, batch}: Options) {
  if (!source.removed) {
    const login = host.sourceLoginAction(source);
    if (source.kind !== 'ai' && source.needsLogin && source.sourceUrl) outside(parent, '去原站', source.sourceUrl);
    if (source.kind === 'ai') {
      const run = button(parent, '检索岗位', () => host.refreshAI([source.id]));
      run.dataset.sourceAiRun = '';
      run.disabled = !source.enabled;
    } else if (login) {
      const connect = button(parent, login.label, () => {
        host.showSourceDetails(source);
        void host.platformAction(source, login.operation);
      });
      connect.dataset.platformConnect = '';
      connect.dataset.platformLabel = login.label;
    } else if (!source.searchOnly && !source.policyUrl &&
        (!source.needsLogin || host.sourceLoginSupported(source) && source.connection?.status === 'connected') &&
        (!batch || source.status !== 'completed')) {
      const sync: SyncButton = button(parent, '同步', () => host.start(source, automatic));
      sync.dataset.sourceSync = '';
      controlState(sync, pending || !source.enabled || automatic && !source.automaticEnabled || source.automatic && !automatic);
      sync.startSync = sync.onclick;
    }
  }
  const details = button(parent, '详情', () => host.showSourceDetails(source));
  details.dataset.sourceDetails = '';
  const operations: [Operation, string][] = source.removed ? [['restore', '恢复来源']] :
    [['toggle', source.enabled ? '停用' : '启用'], ['remove', '删除']];
  for (const [operation, text] of operations) {
    const control = button(parent, text, () => host.manageSource(source, operation, automatic));
    control.dataset.sourceManage = operation;
    controlState(control, operation === 'toggle' && (pending || source.catalogDisabled));
    if (operation === 'remove') control.classList.add('source-remove', 'danger');
  }
  host.sourceJobsLink(parent, source);
  return details;
}

export function createSourceRows(host: Host) {
  function paintPin(control: HTMLButtonElement, source: Listed) {
    const on = host.pinned(source);
    const label = on ? '取消置顶' : '置顶';
    if (!control.firstChild) {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(icon.namespaceURI, 'path');
      path.setAttribute('d', 'M14.5 3 21 9.5l-1.5 1.4-1.6-.4-4.2 5.2-.2 2.5-1.2 1.1-7.6-7.6 1.1-1.2 2.5-.2 5.2-4.2-.4-1.6Z M8.5 15.5 3 21');
      icon.append(path);
      control.append(icon);
    }
    control.setAttribute('aria-pressed', String(on));
    control.setAttribute('aria-label', label);
    control.title = label;
  }

  function identity(row: Row, source: Listed) {
    const cell = add(row, 'td', '', 'source-identity');
    const copy = add(cell, 'div', '', 'grow');
    const line = add(copy, 'div', '', 'source-title-line');
    const heading = add(line, 'h3', source.name);
    if (!source.removed) {
      const pin = button(line, '', () => host.togglePin(pin, source));
      pin.dataset.sourcePin = '';
      paintPin(pin, source);
    }
    if (source.isNew && !source.removed && host.recordNew(source)) add(heading, 'span', '新', 'source-new');
    const url = source.sourceUrl;
    outside(copy, host.sourceHost(url), url, source.name);
    if (source.searchOnly && !source.removed) add(copy, 'p', '全站在招 ' + host.searchSourceScale(source));
    if (source.kind === 'ai') {
      row.dataset.sourceKind = 'ai';
      host.aiBadge(copy);
    }
  }

  function layoutSource(card: Row, original: Listed, {pending = false, automatic = false}: TableMode = {}) {
    const source = {...original, removed: original.removed ?? !!original.removedAt};
    host.observeResult(source);
    card.source = source;
    card.dataset.sourceId = source.id;
    card.dataset.automatic = String(automatic);
    card.dataset.pending = String(pending);
    card.dataset.removed = String(source.removed);
    card.dataset.search = (source.name + ' ' + source.sourceUrl + ' ' + (source.coverage ?? '')).toLowerCase();
    card.dataset.enabled = String(!!source.enabled && !source.removed);
    card.dataset.state = source.removed ? 'removed' : pending ? 'verification' : source.status ?? 'never';
    identity(card, source);
    const options = {automatic, pending, ...host.status(source, automatic)};
    renderSourceStatus(card, source, options);
    const actions = add(card, 'td', '', 'actions source-actions');
    const details = rowActions(host, actions, source, options);
    host.decorate(card);
    details.classList.add('small');
    card.tabIndex = 0;
    card.setAttribute('aria-label', source.name);
  }
  return {paintPin, layoutSource};
}
