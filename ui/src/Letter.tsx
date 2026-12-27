import {MailBodyStatus, type MissingBody} from './MailBodyStatus';
import {MailEvidence, type ReaderEvidence} from './MailEvidence';
import {MailTags, type CategoryView} from './MailTags';
import type {ReadableLetter} from './mail-body-contract';
import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

interface Reading {
  category?: CategoryView;
  evidence?:ReaderEvidence;
  missing?:MissingBody;
  sender?: string;
  received: string;
  text: ReadableLetter['body'];
  body: HTMLPreElement | null;
  links: HTMLDetailsElement | null;
  redirects?: ReadableLetter['redirectLinks'];
}

interface Excerpt {
  index: number;
  quote: string;
}

function Body({text, excerpt}: {text: string; excerpt?: Excerpt}) {
  if (!excerpt) return text;
  const {index, quote} = excerpt;
  return <>{text.slice(0,index)}<mark tabIndex={-1}>{quote}</mark>{text.slice(index+quote.length)}</>;
}

function Letter({view, excerpt, lookup}: {view: Reading; excerpt?: Excerpt; lookup:(text:unknown)=>(()=>void)|null}) {
  const {sender, received, body, text, links, redirects = []} = view;
  return <>
    {view.missing && createPortal(<MailBodyStatus view={view.missing}/>, view.missing.host)}
    {view.evidence && <MailEvidence view={view.evidence} lookup={lookup}/>}
    {view.category && createPortal(<MailTags view={view.category}/>,view.category.host)}
    <div><dt>发件人</dt><dd>{sender || '未提供发件人'}</dd></div>
    <div><dt>收件时间</dt><dd>{received}</dd></div>
    {body && createPortal(<Body text={text} excerpt={excerpt}/>, body)}
    {links && createPortal(<>
      <summary>邮件中的跳转链接（{redirects.length}）</summary>
      {redirects.map((url,i) => <p key={i} style={{overflowWrap:'anywhere'}}>{url}</p>)}
    </>, links)}
  </>;
}

// Keep the original pre/details siblings and the native commands in the reader.
export function mountLetter(host: HTMLDListElement, view: Reading) {
  const root = createRoot(host);
  const paint = (excerpt?: Excerpt) => flushSync(() => root.render(<Letter view={view} excerpt={excerpt} lookup={evidence}/>));
  function evidence(text: unknown) {
    const {body, text:source} = view;
    const quote = typeof text === 'string' ? text.trim() : '';
    const index = source.indexOf(quote);
    if (!body || !quote || index < 0 || source.indexOf(quote,index+1) !== -1) return null;
    return () => {
      if (!body.isConnected) return;
      paint({index,quote});
      const mark = body.querySelector('mark');
      mark?.focus({preventScroll:true});
      mark?.scrollIntoView({block:'nearest'});
    };
  }
  paint();
  return {dispose: () => root.unmount(), evidence};
}
