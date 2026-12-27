import {inline, type LinkPolicy} from './AgentInline';
import type {ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';

interface Message { id: string; role: string; text: string }
interface Page { messages: Message[]; messageStart?: number }
interface LiveTurn { session: string; start: number }

// The service publishes complete snapshots. Keep the optimistic row until the
// corresponding user message appears, and only animate this turn's first reply.
export function replyFrame(session: Page | undefined, pending: (Message & {count: number}) | undefined,
  live: LiveTurn | null, active: string | null, running: boolean) {
  const messages = session?.messages ?? [];
  const start = session?.messageStart ?? 0;
  const append = pending && !messages.slice(Math.max(0,pending.count-start)).some(m=>m.role==='user');
  const localMessages = append ? [...messages,pending] : messages;
  const onThisTurn = live?.session === active && live.start >= start;
  const since = onThisTurn ? messages.slice(live.start-start) : [];
  const reply = since.find(m=>m.role==='assistant');
  return {
    messages, localMessages, onThisTurn, reply,
    outgoingMessage: since.find(m=>m.role==='user'),
    waiting: !reply && (!!pending || running),
    currentTurn: [...localMessages].reverse().find(m=>m.role==='user')?.id
  };
}

export function mountPending(body: HTMLElement, stage: string) {
  const root = createRoot(body);
  body.setAttribute('role','status');
  function update(text: string) {
    body.setAttribute('aria-label',text);
    flushSync(()=>root.render(<>
      <span aria-hidden="true" className="agent-pending-stage">{text}</span>
      <span className="agent-pending-dots" aria-hidden="true"><i/><i/><i/><i/></span>
    </>));
  }
  update(stage);
  return {update,dispose:()=>root.unmount()};
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim());
const separator = (line: string) => /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
const item = /^\s*(?:([-+*])|\d+[.)])\s+(.+)$/;

function Blocks({text, guide, links}: {text: string; guide: boolean; links: LinkPolicy}) {
  function write(lines: string[]) {
    const children:ReactNode[]=[];
    for (const line of lines) {
      if (children.length) children.push(<br key={children.length}/>);
      children.push(inline(line,links,!guide));
    }
    return children;
  }
  const raw = String(text).replace(/\r/g,'');
  if (guide) return raw.split(/\n(?:[ \t]*\n)+/).map((block,i) =>
    block.trim() ? <p key={i}>{write(block.trim().split('\n'))}</p> : null);

  const blocks: ReactNode[] = [];
  const lines = raw.split('\n');
  for (let i=0;i<lines.length;) {
    const key=i, line=lines[i];
    if (!line.trim()) {i++;continue;}
    if (/^\s*```/.test(line)) {
      const contents=[];
      i++;
      while(i<lines.length&&!/^\s*```/.test(lines[i])) contents.push(lines[i++]);
      blocks.push(<pre key={key}><code>{contents.join('\n')}</code></pre>);
      i++;
      continue;
    }
    if (i+1<lines.length && line.includes('|') && separator(lines[i+1])) {
      const rows=[];
      i+=2;
      while(i<lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      blocks.push(<div key={key} className="agent-table" tabIndex={0} aria-label="回答表格">
        <table>
          <thead><tr>{cells(line).map((cell,j)=><th key={j}>{write([cell])}</th>)}</tr></thead>
          <tbody>{rows.map((row,k)=><tr key={k}>
            {row.map((cell,j)=><td key={j}>{write([cell])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>);
      continue;
    }
    const heading=line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const Tag=(['h1','h2','h3','h4','h5','h6'] as const)[heading[1].length-1];
      blocks.push(<Tag key={key}>{write([heading[2]])}</Tag>);
      i++;
      continue;
    }
    const list=line.match(item);
    if (list) {
      const Tag=list[1]?'ul':'ol';
      const entries=[];
      while (i<lines.length) {
        const m=lines[i].match(item);
        if (!m || !!m[1]!==!!list[1]) break;
        entries.push(<li key={i}>{write([m[2]])}</li>);
        i++;
      }
      blocks.push(<Tag key={key}>{entries}</Tag>);
      continue;
    }
    i++;
    while(i<lines.length && lines[i].trim() && !/^\s*(?:#{1,6}\s|```|[-+*]\s|\d+[.)]\s)/.test(lines[i]) &&
      !(i+1<lines.length&&separator(lines[i+1]))) i++;
    blocks.push(<p key={key}>{write(lines.slice(key,i))}</p>);
  }
  return blocks;
}

export function mountReply(host: HTMLElement, text: string, guide: boolean, links: LinkPolicy) {
  return mountView(host,<Blocks text={text} guide={guide} links={links}/>);
}
