import {entryToken,numberEntries,type editedExperienceBullets,type createEntryController} from './ResumeEntries';
import type {Asset,Entry,createResumeFields} from './ResumeFields';

type Fields=ReturnType<typeof createResumeFields>;
type Education=Parameters<Fields['education']>[1];
type FieldDraft=Parameters<typeof createResumeFields>[0]['doc'];
type Reference=Parameters<Fields['reference']>[2] & {
  experienceId:string;
  kind:string;
  bullets:ReturnType<typeof editedExperienceBullets>;
};
type Manual=Entry & {section:string;source:string};
type AssetRef=Asset & {id:string};
interface Layout {
  moduleOrder:string[];
  sectionOrder:string[];
  hiddenSkillIds:string[];
  hiddenExperienceIds:string[];
  hiddenSections:string[];
  deletedSections:string[];
  sectionTitles:Record<string,string>;
  entryOrder?:Record<string,string[]>;
}
export type ModuleDraft=FieldDraft & {
  basics:{education?:Education[];photo?:string};
  presentation:Layout;
  manualEntries:Manual[];
  experiences:Reference[];
  skills:AssetRef[];
  certificates:AssetRef[];
};
type FieldChange=Parameters<Parameters<typeof createResumeFields>[0]['changed']>[0];
export type Revision=NonNullable<FieldChange> & {copyEntry?:{from:string;to:string}};
export interface EditorOptions {
  changed(change?:Revision):void;
  previewOrder?:Parameters<typeof createEntryController>[2];
  editingId?:string;
  readonly?:boolean;
  independent?:boolean;
  updatePersonal?():void;
  referenceSection?(key:string):void;
}

interface Body {
  key:string;
  box:HTMLDetailsElement;
  summary:HTMLElement;
  body:HTMLElement;
  bottomActions:HTMLElement;
  initial:boolean;
  wasEmpty:ReadonlySet<string|undefined>;
  doc:ModuleDraft;
  items:WeakMap<HTMLElement,unknown>;
  form:Pick<Fields,'deleteGlyph'>;
  readonly:boolean;
  order:(layout:Layout,key:string,rows:HTMLElement[],token:typeof entryToken)=>unknown;
}

function groupEntryActions(container:HTMLElement, form:Body['form']){
  for(const entry of container.querySelectorAll<HTMLElement>(':scope>.resume-item')){
    const title=entry.querySelector(':scope>h3');
    const remove=Array.from(entry.querySelectorAll<HTMLButtonElement>(':scope>button,:scope>.resume-tools>button'))
      .find(button=>/^删除/.test(button.textContent));
    if(!title||!remove)continue;
    const head=document.createElement('div');
    head.className='resume-entry-heading';
    entry.prepend(head);
    head.append(title,remove);
    remove.setAttribute('aria-label',remove.textContent);
    remove.title=remove.textContent;
    form.deleteGlyph(remove);
  }
}

// Keep the original nodes and their draft identities. The order controller
// moves these nodes directly during a drag, before committing the new order.
export function assembleResumeModule(options:Body){
  const {key,box,body,summary,bottomActions,doc,wasEmpty,initial,items,form,readonly,order}=options;
  if(key!=='basics'){
    const hasContent=!!box.querySelector('.resume-item,.resume-selected-fact')||
      key==='summary'&&!!doc.summary?.trim();
    box.toggleAttribute('data-empty',!hasContent);
    if(hasContent&&(initial||wasEmpty.has(key)))box.open=true;
  }
  for(const child of Array.from(box.children)){
    if(child!==summary&&child!==body&&child!==bottomActions)body.append(child);
  }
  if(bottomActions.children.length)body.append(bottomActions);
  else bottomActions.remove();
  groupEntryActions(body,form);
  if(key==='summary'||key==='basics')return;
  const cards=Array.from(body.children).filter((n):n is HTMLElement=>items.has(n as HTMLElement));
  if(cards.length<2)return;
  if(key!=='education'){
    cards.sort((a,b)=>Number(!!a.dataset.manualId)-Number(!!b.dataset.manualId));
    order(doc.presentation,key,cards,entryToken);
    for(const card of cards)body.insertBefore(card,bottomActions.parentElement?bottomActions:null);
  }
  numberEntries(cards);
  if(!readonly)for(const card of cards){
    card.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
    card.tabIndex=0;
  }
}

export function duplicateResumeEntry(doc:ModuleDraft,key:string,entry:Manual){
  const id=crypto.randomUUID();
  const order=doc.presentation.entryOrder?.[key];
  const index=order?.indexOf('m:'+entry.id);
  if(order&&index!==undefined&&index>=0)order.splice(index+1,0,'m:'+id);
  doc.manualEntries.splice(doc.manualEntries.indexOf(entry)+1,0,{...structuredClone(entry),id});
  return id;
}

export function readEditorSections(root:HTMLElement){
  const keys=(selector:string)=>new Set(Array.from(root.querySelectorAll<HTMLElement>(selector),node=>node.dataset.module));
  return {
    editingAssets:new Set(Array.from(root.querySelectorAll<HTMLElement>('.resume-asset[data-editing]'),node=>node.dataset.assetKey!)),
    opened:keys('.resume-module[open]'),
    initial:!root.children.length,
    wasEmpty:keys('.resume-module[data-empty]'),
    optionalOpen:!!root.querySelector('.resume-optional-fields:not(.resume-social)[open]'),
    socialOpen:!!root.querySelector('.resume-social[open]')
  };
}
export function filledResumeGroup(group:HTMLElement){
  return Array.from(group.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>(
    'input:not([type=checkbox]):not([type=file]),textarea'
  )).some(n=>n.value.trim());
}

export function resumeEntryReveal(root:HTMLElement,reduced:()=>boolean,
  reveal:(card:HTMLElement,options:{focus:HTMLElement|null})=>void){
  return (key:string,id?:string)=>{
    const section=root.querySelector<HTMLElement>('[data-module="'+key+'"]')!;
    const card=id?section.querySelector<HTMLElement>('[data-manual-id="'+CSS.escape(id)+'"]'):
      Array.from(section.querySelectorAll<HTMLElement>('.resume-item')).at(-1);
    if(!card)return;
    // Only the newly authored card moves, never every card rebuilt by rerender().
    if(!reduced())card.animate([{opacity:.3,translate:'0 7px'},{opacity:1,translate:'0 0'}],
      {duration:205,easing:'ease-out',id:key==='skills'?'resume-skill-in':'resume-entry-in'});
    reveal(card,{focus:card.querySelector('input,textarea')});
  };
}
