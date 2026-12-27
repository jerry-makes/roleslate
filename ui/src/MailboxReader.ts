import type {Message, StoredMail} from './workbench-contract';

interface ReaderPort {
  root:HTMLElement;
  feedback:HTMLElement;
  workspace:{
    showsMessage(id:string):boolean;
    updateReadBadges():void;
    showReader(value?:boolean,pendingId?:string):void;
    paintReader():void;
    revealReader():void;
  };
  selected():string|null;
  detail():StoredMail|null;
  messages():Message[];
  currentSource():boolean;
  changing():boolean;
  canMark():boolean;
  onSelect():void;
  show(id:string,message:StoredMail|null,error:boolean):void;
  replace(message:StoredMail):void;
  rememberView():void;
  read(id:string):Promise<StoredMail>;
  mark(id:string):Promise<{readAt:string}>;
  retry(message:string,retry:()=>void):void;
  paged():boolean;
  refresh():Promise<unknown>;
  hold(previous:Element|null,trigger:Element|null,slow:()=>void):()=>unknown;
}

type Identity=Pick<Message,'id'|'accountId'>;
const mailKey=(message:Identity)=>JSON.stringify([message.accountId??null,message.id]);

// A cached letter may render immediately. An explicit selection still reads
// the authoritative copy and must match both the message and its account.
export function createMailboxReader(port:ReaderPort){
  const {workspace,root,feedback}=port;
  const recent=new Map<string,StoredMail>();
  let generation=0;
  let opening=0;
  let waiting:(()=>unknown)|null=null;
  let writes=Promise.resolve();

  function remember(message:StoredMail){
    const key=mailKey(message);
    recent.delete(key);
    recent.set(key,message);
    if(recent.size>8)recent.delete(recent.keys().next().value!);
  }

  function markRead(message:StoredMail){
    if(message.readAt)return;
    async function write(){
      const confirmed=message.readAt??port.messages().find(row=>row.id===message.id)?.readAt;
      if(confirmed){
        message.readAt=confirmed;
        const detail=port.detail();
        if(detail?.id===message.id){
          detail.readAt=confirmed;
          workspace.updateReadBadges();
        }
        return;
      }
      try{
        const result=await port.mark(message.id);
        message.readAt=result.readAt;
        const detail=port.detail();
        if(detail?.id===message.id)detail.readAt=result.readAt;
      }catch(error){
        port.retry('已读状态未保存：'+(error as Error).message,()=>markRead(message));
        return;
      }
      if(port.paged()&&!port.changing())await port.refresh();
    }
    writes=writes.then(write,write);
    return writes;
  }
  function markVisible(message:StoredMail|null){
    if(message&&port.canMark()&&port.selected()===message.id&&workspace.showsMessage(message.id)){
      void markRead(message);
    }
  }

  function release(){
    waiting?.();
    waiting=null;
  }
  function cancel(){
    ++generation;
    opening=0;
    release();
  }

  async function open(id:string){
    const row=port.messages().find(message=>message.id===id);
    if(port.changing()||!row||!port.currentSource())return;
    port.onSelect();
    cancel();
    const key=mailKey(row),ticket=generation;
    opening=ticket;
    const cached=recent.get(key);
    let shown=false;
    function present(message:StoredMail|null,error=false){
      if(ticket!==generation)return;
      release();
      // A slow placeholder is not a committed selection. Cancelling it must
      // leave the last complete record available to list redraw and recovery.
      if(!message&&!error){
        workspace.showReader(true,id);
        shown=true;
        return;
      }
      port.show(id,message,error);
      if(shown)workspace.paintReader();
      else workspace.showReader();
      shown=true;
      workspace.revealReader();
    }
    if(cached)present(cached);
    else waiting=port.hold(root.querySelector('.mail-reading-pane'),
      root.querySelector('[data-mail-id="'+CSS.escape(id)+'"]'),()=>present(null));
    feedback.textContent='';
    try{
      const value=await port.read(id);
      if(ticket!==generation)return;
      if(mailKey(value)!==key)throw Error('这封邮件暂时无法读取');
      const changed=!cached||JSON.stringify(cached)!==JSON.stringify(value);
      remember(value);
      const url=new URL(location.href);
      url.searchParams.set('mail',id);
      history.replaceState(history.state,'',url);
      if(!cached)present(value);
      else{
        port.replace(value);
        if(changed)workspace.paintReader();
      }
      if(value.readAt)port.rememberView();
      else markVisible(value);
    }catch(error){
      if(ticket===generation){
        recent.delete(key);
        present(null,true);
        feedback.textContent=(error as Error).message;
      }
    }finally{
      if(opening===ticket)opening=0;
    }
  }
  return {
    open,markVisible,cancel,read:port.read,remember,
    clear:()=>recent.clear(),
    invalidate:()=>++generation,
    get ticket(){return generation;},
    get opening(){return opening!==0;},
    get waiting(){return !!waiting;}
  };
}
