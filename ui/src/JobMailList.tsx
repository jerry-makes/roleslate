import {useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {mountRows, mountView} from './mount-rows';

interface LinkedMail {
  id: string;
  subject?: string;
  sender?: string;
  receivedAt?: string | null;
}

interface MailReader {
  load(id: string): Promise<{mail: {selected?: {id: string; body: string} | null}}>;
  isCurrent(): boolean;
  placeholder(button: HTMLButtonElement, label: string): void;
}

type ReadState =
  | {kind: 'idle' | 'failed'}
  | {kind: 'reading'; label: string}
  | {kind: 'loaded'; body: string; expanded: boolean};

function LinkedMessage({item, reader}: {item: LinkedMail; reader: MailReader}) {
  const [bodyId] = useState(() => 'journey-mail-' + crypto.randomUUID());
  const [state, setState] = useState<ReadState>({kind: 'idle'});
  const button = useRef<HTMLButtonElement>(null);
  const subject = item.subject || '无主题邮件';
  const expanded = state.kind === 'failed' || (state.kind === 'loaded' && state.expanded);
  const busy = state.kind === 'reading';
  const label = state.kind === 'reading' ? state.label : state.kind === 'failed' ? '重试查看'
    : expanded ? '收起邮件' : '查看邮件';

  // Use the same delayed indicator as the other local reads. The button
  // keeps its accessible name and control relationship while it is disabled.
  useLayoutEffect(() => {
    if (busy && button.current) reader.placeholder(button.current, '正在读取邮件正文');
  }, [busy, reader]);

  async function read() {
    if (busy) return;
    if (state.kind === 'loaded') {
      setState({...state, expanded: !state.expanded});
      return;
    }
    flushSync(() => setState({kind: 'reading', label}));
    const current = () => button.current?.isConnected && reader.isCurrent();
    try {
      const {mail: {selected}} = await reader.load(item.id);
      if (!current()) return;
      if (!selected || selected.id !== item.id) throw Error('linked_mail_unavailable');
      setState({kind: 'loaded', body: selected.body, expanded: true});
    } catch {
      if (current()) setState({kind: 'failed'});
    }
  }

  return (
    <article className="journey-mail-item">
      <div className="journey-mail-info">
        <h4>{subject}</h4>
        <div className="journey-mail-meta">
          <span>{item.sender || '发件人未提供'}</span>
          <time dateTime={item.receivedAt || undefined}>
            {item.receivedAt ? new Date(item.receivedAt).toLocaleString('zh-CN') : '接收时间未提供'}
          </time>
        </div>
      </div>
      <button ref={button} className="secondary" type="button" disabled={busy}
        aria-label={label + '：' + subject} aria-expanded={expanded} aria-controls={bodyId}
        onClick={read}>{busy ? null : label}</button>
      <div className="journey-mail-content" id={bodyId} hidden={!expanded}>
        {state.kind === 'loaded' && <pre className="journey-mail-body">{state.body}</pre>}
        {state.kind === 'failed' && <p className="status" role="status">邮件暂时无法读取，请重试。</p>}
      </div>
    </article>
  );
}

export function mountJobMailList(host: HTMLElement, messages: readonly LinkedMail[], reader: MailReader) {
  return mountRows(host, messages, (item, index) => <LinkedMessage key={index} item={item} reader={reader}/>);
}

export interface LinkedMailResult {
  messages: readonly LinkedMail[];
  connection?: string;
  selected?: {id: string; body: string} | null;
}

interface PanelProps {
  mail: LinkedMailResult;
  reader: MailReader;
  icon(): HTMLElement;
  empty(description: string): HTMLElement;
}

function JobMailPanel({mail, reader, icon, empty}: PanelProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const header = useRef<HTMLElement>(null);
  const connection = mail.connection === 'ready' ? '' : mail.connection === 'not_connected'
    ? '邮箱未连接；这里仅显示已有缓存。' : '邮箱连接需要检查；这里仅显示已有缓存。';
  const hasMessages = mail.messages.length > 0;

  // Share the native career icon and empty state without an extra layout wrapper.
  useLayoutEffect(() => {
    const symbol = icon();
    title.current?.prepend(symbol);
    const placeholder = hasMessages ? null : empty(connection);
    if (placeholder) header.current?.after(placeholder);
    return () => {
      symbol.remove();
      placeholder?.remove();
    };
  }, [connection, hasMessages, icon, empty]);

  return <>
    <header ref={header} className="managed-mail-heading">
      <h3 ref={title} className="career-panel-identity">当前岗位的关联邮件</h3>
      <a className="ui-action-link secondary" href="/mailbox">打开招聘邮箱</a>
    </header>
    {hasMessages && <>
      {connection && <p className="hint journey-mail-connection">{connection}</p>}
      <div className="journey-resource-content journey-mail-list">
        {mail.messages.map((item, index) => <LinkedMessage key={index} item={item} reader={reader}/>)}
      </div>
    </>}
  </>;
}

export function mountJobMailPanel(host: HTMLElement, props: PanelProps) {
  return mountView(host, <JobMailPanel {...props}/>);
}
