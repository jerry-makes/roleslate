import {noteDefaults,notePosition,type NoteAppearance,type NoteOwner} from '../../app/note-contract.mjs';
import type {noteComposer} from './NoteComposer';
import type {noteShortcuts} from './NoteShortcuts';

type Note = {id:string; revision:number; text:string; appearance:NoteAppearance};
type Reference = {id:string; expectedRevision:number};
type Draft = {text:string; jobKey:string|null; appearance:NoteAppearance};
type Create = Draft & {kind:'notes'; operation:'save'; mutationId:string} & Partial<Reference>;
type Edit = Reference & {kind:'notes'} & (
  {operation:'save'; text:string; appearance:NoteAppearance} |
  {operation:'appearance'; appearance:Partial<NoteAppearance>}
);
type Failure = Error & {profileChanged?:boolean};
type Control = HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

interface Shared {
  refresh(force:boolean):Promise<void>;
  notify():void;
}

type ActivePaper = Parameters<ReturnType<typeof noteShortcuts>['is']>[0];
interface Paper extends ActivePaper {
  note:Note;
  message:HTMLElement;
  appearance:NoteAppearance;
  savingFrame?:boolean;
}

interface Editor extends Shared {
  api(path:'/edit',body:Edit):Promise<{note?:Note}>;
  apply(view:Paper,note:Note):void;
  reviewConflict?(view:Paper):Promise<void>;
  shortcuts:Pick<ReturnType<typeof noteShortcuts>,'is'|'update'>;
}

export function noteWriter({api,apply,shortcuts,refresh,notify,reviewConflict}:Editor) {
  return async function save(view:Paper,patch:Partial<NoteAppearance>={},appearanceOnly=false) {
    if(view.pending)return false;
    view.pending=true;
    view.toggle.disabled=true;
    view.element.setAttribute('aria-busy','true');
    view.message.textContent='';
    shortcuts.update(view);

    const appearance={...view.appearance,...patch};
    const {id,revision:expectedRevision}=view.note;
    const input:Edit=view.dirty&&!appearanceOnly
      ? {kind:'notes',operation:'save',id,expectedRevision,text:view.text.value,appearance}
      : {kind:'notes',operation:'appearance',id,expectedRevision,appearance:appearanceOnly?patch:appearance};
    const selector=appearanceOnly?'button':'input,textarea,select,button';
    const controls=Array.from(view.element.querySelectorAll<Control>(selector))
      .filter(control=>!control.classList.contains('note-quick-action'))
      .map(control=>[control,control.disabled] as const);
    for(const [control] of controls)control.disabled=true;
    try {
      const result=await api('/edit',input);
      if(!appearanceOnly)view.dirty=false;
      view.appearance=appearance;
      if(!view.savingFrame)view.pending=false;
      // The acknowledged revision remains authoritative even if the read fails.
      if(result.note)apply(view,result.note);
      await refresh(true);
      view.actions.hidden=!view.dirty||!shortcuts.is(view);
      view.message.textContent='';
      notify();
      return true;
    } catch(cause) {
      const error=cause as Failure;
      if(!error.profileChanged && error.message==='career_revision_conflict' &&
         input.operation==='save' && !view.savingFrame && reviewConflict){
        try { await reviewConflict(view); }
        catch { view.message.textContent='无法读取已保存的便签。你写的正文还在，请重试。'; }
        return false;
      }
      view.message.textContent=error.profileChanged?error.message:
        error.message==='career_revision_conflict'?'这张便签已更新。请先复制未保存的文字，再重新打开。':
        !view.text.value.trim()?'未保存：请填写便签内容。':'便签未保存，文字还在。请重试。';
      return false;
    } finally {
      view.pending=false;
      for(const [control,disabled] of controls)control.disabled=disabled;
      view.toggle.disabled=false;
      view.element.removeAttribute('aria-busy');
      shortcuts.update(view);
    }
  };
}

type Fields = ReturnType<typeof noteComposer>;
interface Composer {
  element:HTMLElement;
  text:Fields['text'];
  palette:Fields['palette'];
  owner:NoteOwner;
  frame?:Partial<Pick<NoteAppearance,'x'|'y'|'width'|'height'>>;
  dirty:boolean;
  pending:boolean;
  closing?:boolean;
}

interface Creation extends Shared, Pick<Fields,'form'|'pinned'|'fixed'|'status'> {
  api(path:'/edit',body:Create,signal:AbortSignal):Promise<{note:Note}>;
  jobKey:string;
  index():number;
  discard():void;
  published(note:Note):void;
  chooseAction(options:{
    title:string; message:string;
    actions:{label:string; value:string; primary?:boolean; danger?:boolean}[];
  }):Promise<string|null>;
}

// Each open draft owns its pending mutation. A lost reply can mean that a note
// already exists. Resolve that write before applying any edits made meanwhile.
export function noteDraftSession(comp:Composer, options:Creation) {
  const {text,element,owner,palette}=comp;
  const {index,jobKey,form,pinned,fixed,status,api,discard,refresh,notify,chooseAction}=options;
  let unconfirmed:Create|null=null;
  let created:Note|undefined;

  async function write(input:Create) {
    unconfirmed=input;
    const result=await api('/edit',input,AbortSignal.timeout(5000));
    created=result.note;
    unconfirmed=null;
  }

  async function save() {
    if(comp.pending||!form.reportValidity())return false;
    comp.pending=true;
    element.setAttribute('aria-busy','true');
    status.textContent='保存中…';
    const controls=Array.from(element.querySelectorAll<Control>('button,input,textarea,select'));
    for(const control of controls)control.disabled=true;
    try {
      const slot=index();
      const draft:Draft={
        text:text.value,jobKey:jobKey||null,
        appearance:{...noteDefaults,owner,icon:palette.value,positionFixed:fixed.checked,
          pinned:pinned.checked,expanded:pinned.checked,...notePosition(slot),...comp.frame}
      };
      if(unconfirmed)await write(unconfirmed);
      const fields=['icon','pinned','positionFixed'] as const;
      const saved=created;
      if(!saved||saved.text!==draft.text.trim()||fields.some(k=>saved.appearance[k]!==draft.appearance[k])) {
        await write({kind:'notes',operation:'save',...draft,
          ...(saved?{id:saved.id,expectedRevision:saved.revision}:{}),mutationId:crypto.randomUUID()});
      }
      if(created)options.published(created);
      discard();
      void refresh(true);
      notify();
      return true;
    } catch(cause) {
      const error=cause as Failure;
      if(error.message==='invalid_career_input')unconfirmed=null;
      status.textContent=error.profileChanged?error.message:unconfirmed?
        '暂未确认保存，输入仍在。请重试或关闭。':'未保存，请检查输入后重试。';
      return false;
    } finally {
      comp.pending=false;
      if(!element.inert){
        element.removeAttribute('aria-busy');
        for(const control of controls)control.disabled=false;
      }
    }
  }

  async function close() {
    if(comp.pending||comp.closing)return;
    if(!comp.dirty){discard();return;}
    comp.closing=true;
    try {
      const choice=await chooseAction({
        title:'保留这张随心贴？',
        message:unconfirmed?'先前的请求可能已送达。放弃只会清除本地输入。':'放弃后，本次输入将无法恢复。',
        actions:[
          {label:'继续编辑',value:'edit'},
          {label:'保存随心贴',value:'save',primary:true},
          {label:'放弃并关闭',value:'discard',danger:true}
        ]
      });
      if(choice==='discard')discard();
      else if(choice!=='save'||!await save())text.focus({preventScroll:true});
    } finally {
      comp.closing=false;
    }
  }
  return {save,close};
}
