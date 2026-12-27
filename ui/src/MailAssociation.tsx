import type {MailJobCandidate} from '../../app/mail-job-matching.mjs';
import type {highlightSearch} from '../../app/public/search-highlight.mjs';
import {mountView} from './mount-rows';

interface Application {
  id:string;
  title:string;
  company:string;
}
interface Choices {
  rows:Application[];
  query:string;
  choice:string;
  initial:string;
  historical:boolean;
  highlight:typeof highlightSearch;
  select(id:string,input:HTMLInputElement,pinned:boolean):void;
}

// A selected application outside the search is kept above the unlink option.
// When that choice changes the drawer restores focus after rebuilding the list.
export function mountApplicationChoices(host:HTMLElement,view:Choices){
  const {rows,choice,query,highlight}=view;
  const visible=rows.filter(a=>[a.company,a.title].join(' ').toLocaleLowerCase().includes(query));
  const chosen=rows.find(a=>a.id===choice);
  const pinned=chosen&&!visible.some(a=>a.id===chosen.id)?chosen:null;
  const none={id:'',title:view.initial?'解除关联':'暂不关联申请',company:'保留邮件与已有日程'};
  const items=[...(pinned?[pinned]:[]),none,...visible];
  return mountView(host,<>
    {items.map((item,index)=><label className="mail-application-choice" key={index}>
      <input type="radio" name="mail-application" value={item.id} ref={radio=>{
        if(!radio)return;
        radio.checked=item.id===choice;
        radio.onchange=()=>view.select(item.id,radio,!!pinned);
      }}/>
      <span>
        <strong ref={n=>{if(n)highlight(n,item.title,item.id?query:'');}}/>
        <small ref={n=>{if(n)highlight(n,item.company,item.id?query:'');}}/>
      </span>
    </label>)}
    {!rows.length&&<p className="mail-helper">
      {view.historical?'暂无其他可关联申请。':'暂无已有申请，可先保留为未关联邮件。'}
    </p>}
  </>);
}

interface Suggestions {
  candidates:MailJobCandidate[];
  markWrite(button:HTMLButtonElement):void;
  bind(candidate:MailJobCandidate):void;
}
export function mountMailCandidates(host:HTMLElement,view:Suggestions){
  return mountView(host,view.candidates.map((candidate,index)=>
    <div className="mail-relation-candidate" key={index}>
      <div className="mail-relation-copy">
        <strong>{candidate.title}</strong>
        {!!candidate.company&&<small>{candidate.company}</small>}
        <details className="mail-match-evidence">
          <summary>匹配依据</summary>
          {candidate.evidence?.map((quote,i)=><p key={i}>{quote}</p>)}
        </details>
      </div>
      <button className="secondary" type="button" aria-label={'绑定 '+candidate.company+' · '+candidate.title}
        ref={b=>{
          if(!b)return;
          b.onclick=()=>view.bind(candidate);
          view.markWrite(b);
        }}>绑定</button>
    </div>
  ));
}
