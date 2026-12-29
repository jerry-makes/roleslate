import {titleMatches} from './TitleFlow';
import {mountRows} from './mount-rows';
import type {Message} from './workbench-contract';

interface Inbox {
  items: Message[];
  query: string;
  selected: string | null;
  types: Record<string, string>;
  addresses: Map<string, string>;
  showAccounts: boolean;
  date(at: string): string;
  status(mail: Message): string;
  tone(mail: Message): string;
  searchTextParts(text: string, query: string): {text: string; match: boolean}[];
  bind(row: HTMLElement, mail: Message): void;
}

function Highlight({text, view}: {text: string; view: Inbox}) {
  return <>{view.searchTextParts(text, view.query).map((part, index) =>
    part.match ? <mark key={index} className="workbench-search-match">{part.text}</mark> : part.text
  )}</>;
}

function MailRow({mail, view}: {mail: Message; view: Inbox}) {
  const review = mail.event?.kind === 'review';
  const category = mail.eventLabel || (mail.relevant ? view.types[mail.type] ?? '招聘通知' : '普通邮件');
  const stamp = view.date(mail.receivedAt);
  const address = view.showAccounts && mail.origin !== 'paste' && mail.sourceLabel
    ? view.addresses.get('account:' + mail.accountId) ?? mail.sourceLabel : undefined;

  return <article className="mail-list-row" data-mail-id={mail.id} data-unread={String(!mail.readAt && !mail.ignored)}
    aria-pressed={mail.id === view.selected} ref={el => { if (el) view.bind(el, mail); }}>
    <div className="mail-list-copy">
      <div className="mail-list-title">
        <h3>{titleMatches(view.searchTextParts(mail.subject,view.query))}</h3>
        <span className="mail-list-badges">
          <span className={'mail-status ' + view.tone(mail)} data-mail-state="">{view.status(mail)}</span>
          <span className={'mail-status ' + (review ? 'pending' : 'type')} data-mail-category="">{review ? '待确认' : category}</span>
        </span>
      </div>
      <div className="mail-list-meta">
        <span className="mail-list-sender" title={mail.sender || '未提供发件人'}>
          {mail.sender ? <Highlight text={mail.sender} view={view}/> : '未提供发件人'}
        </span>
        {mail.timeElapsed ? <span className="mail-status quiet">时间已过</span> : null}
        <time title={stamp}>{stamp.split(' ')[0]}</time>
      </div>
      {mail.bodyPreview && <p className="mail-list-excerpt"><Highlight text={mail.bodyPreview} view={view}/></p>}
      {address !== undefined && <span className="mail-source-name" title={address}>{address}</span>}
    </div>
  </article>;
}

export function mountInboxRows(host: HTMLElement, view: Inbox) {
  return mountRows(host, view.items, mail => <MailRow key={mail.id} mail={mail} view={view}/>);
}
