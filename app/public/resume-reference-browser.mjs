// @ts-check
/** @typedef {import('../../ui/src/ReferenceView').Choice} Choice */
import {referenceView} from './appearance-page.mjs';
import {emptyState} from './ui-surfaces.mjs';
/** @template {keyof HTMLElementTagNameMap} K @param {HTMLElement} p @param {K} t @param {string} [text] */
const el=(p,t,text)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;p.append(n);return n;};

/** @param {HTMLElement} body @param {Choice[]} choices
 * @param {{empty?:string,referenced?:[string,string?,string?][],searchLabel?:string,
 * reviewSelection?:boolean,toggleRow?:boolean,onSelectionChange?:()=>void}} options */
export function referenceBrowser(body,choices,{empty='没有匹配的资料',referenced=[],searchLabel='搜索引用资料',reviewSelection=false,toggleRow=false,onSelectionChange}={}){
  choices=[...choices,...referenced.map(([title,description='',sourceId])=>({title,description,sourceId,referenced:true}))];
  if(!choices.length)return {refresh(){},show(){}};
  let onlySelected=false;
  function createFilter(){
    if(reviewSelection){
      const toolbar=el(body,'div');
      toolbar.className='resume-reference-toolbar';
      return referenceView.toolbar(toolbar,searchLabel);
    }
    const filter=el(body,'label','搜索资料');
    filter.className='resume-reference-search';
    const search=el(filter,'input');
    search.type='search';search.placeholder='名称或内容';search.setAttribute('aria-label',searchLabel);
    return {search,toggle:null,dispose:undefined};
  }
  const {search,toggle:selectedToggle,dispose}=createFilter();
  if(selectedToggle){
    selectedToggle.onclick=()=>{onlySelected=!onlySelected;selectedToggle.setAttribute('aria-pressed',String(onlySelected));draw();};
  }
  const layout=el(body,'div');layout.className='resume-reference-layout';
  const list=el(layout,'div');list.className='resume-reference-list';
  if(toggleRow)list.classList.add('resume-toggle-list');
  const detail=el(layout,'section');detail.className='resume-reference-detail';detail.setAttribute('aria-label','资料详情与差异');
  /** @type {Choice | undefined} */
  let active=choices[0];
  /** @type {(() => void) | undefined} */
  let releaseList;
  /** @type {(() => void) | undefined} */
  let releasePreview;
  /** @param {Choice | undefined} choice */
  function show(choice){
    active=choice;releasePreview?.();releasePreview=undefined;
    if(!choice)return;
    releasePreview=referenceView.preview(detail,choice,search.value);
    for(const b of /** @type {NodeListOf<HTMLButtonElement>} */(list.querySelectorAll('button[data-choice]'))){
      const index=Number(b.dataset.choice),check=choices[index].check;
      b.setAttribute('aria-pressed',String(toggleRow&&check?check.checked:choices[index]===choice));
    }
  }
  function draw(){
    releaseList?.();
    const q=search.value.trim().toLocaleLowerCase(),visible=choices.filter(c=>(!onlySelected||c.check?.checked)&&(c.title+' '+c.description).toLocaleLowerCase().includes(q));
    releaseList=referenceView.rows(list,{choices,visible,query:q,connect(row,b,choice,index){
      const check=choice.check;
      if(toggleRow&&check){
        // Native checkbox activation owns the checked state and the change event.
        row.onclick=event=>{
          if(event.defaultPrevented||(/** @type {Element} */(event.target)).closest('input,select,textarea,a,label,button:not([data-choice]),[role=button],[contenteditable]'))return;
          check.click();
        };
        check.onfocus=()=>show(choice);
        b.onfocus=()=>show(choice);
      }else b.onclick=()=>show(choice);
      if(check)check.onchange=()=>{
        row.classList.toggle('is-selected',check.checked);show(choice);
        onSelectionChange?.();
        if(onlySelected&&!check.checked){
          const hadFocus=row.contains(document.activeElement);
          draw();
          if(hadFocus)(visible[index+1]?.check??visible[index-1]?.check??selectedToggle)?.focus();
        }
      };
    }});
    layout.querySelector('.resume-reference-filter-empty')?.remove();
    list.hidden=detail.hidden=!visible.length;
    if(!visible.length)emptyState(layout,{title:onlySelected&&!q?'尚未选择资料':empty,heading:'h3',compact:true}).classList.add('resume-reference-filter-empty');
    show(active&&visible.includes(active)?active:visible[0]);
  }
  search.oninput=draw;draw();return {refresh:draw,show,dispose};
}
