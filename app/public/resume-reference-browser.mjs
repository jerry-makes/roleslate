import {highlightSearch} from './search-highlight.mjs';
import {appendTextElement as el,emptyState} from './ui-surfaces.mjs';

export function referenceBrowser(body,choices,{empty='没有匹配的资料',referenced=[],searchLabel='搜索引用资料',reviewSelection=false,toggleRow=false,onSelectionChange}={}){
  choices=[...choices,...referenced.map(([title,description='',sourceId])=>({title,description,sourceId,referenced:true}))];
  if(!choices.length)return {refresh(){},show(){}};
  const toolbar=reviewSelection?el(body,'div'):body;
  if(reviewSelection)toolbar.className='resume-reference-toolbar';
  const filter=el(toolbar,'label',reviewSelection?searchLabel:'搜索资料');
  filter.className='resume-reference-search';
  const search=el(filter,'input');search.type='search';search.placeholder='名称或内容';search.setAttribute('aria-label',searchLabel);
  let onlySelected=false;
  const selectedToggle=reviewSelection?el(toolbar,'button','只看已选'):null;
  if(selectedToggle){
    selectedToggle.type='button';selectedToggle.className='secondary';
    selectedToggle.setAttribute('aria-pressed','false');
    selectedToggle.onclick=()=>{onlySelected=!onlySelected;selectedToggle.setAttribute('aria-pressed',String(onlySelected));draw();};
  }
  const layout=el(body,'div');layout.className='resume-reference-layout';
  const list=el(layout,'div');list.className='resume-reference-list';
  if(toggleRow)list.classList.add('resume-toggle-list');
  const detail=el(layout,'section');detail.className='resume-reference-detail';detail.setAttribute('aria-label','资料详情与差异');
  let active=choices[0];
  function show(choice){
    active=choice;detail.replaceChildren();
    if(!choice)return;
    highlightSearch(el(detail,'h3'),choice.title,search.value);
    const description=choice.description??'',pieces=description.match(/^当前简历：([\s\S]*?)\n我的经历：([\s\S]*)$/);
    if(pieces){
      const diff=el(detail,'div');diff.className='resume-reference-diff';
      for(const [label,text] of [['当前简历',pieces[1]],['我的经历',pieces[2]]]){
        const pane=el(diff,'section');el(pane,'h4',label);highlightSearch(el(pane,'p'),text||'未填写',text?search.value:'');
      }
    }else highlightSearch(el(detail,'p'),description,search.value);
    if(choice.photo){const img=el(detail,'img');img.src=choice.photo;img.alt='来源照片';img.className='resume-reference-avatar';}
    for(const b of list.querySelectorAll('button[data-choice]')){
      const index=Number(b.dataset.choice),check=choices[index].check;
      b.setAttribute('aria-pressed',String(toggleRow&&check?check.checked:choices[index]===choice));
    }
  }
  function draw(){
    list.replaceChildren();
    const q=search.value.trim().toLocaleLowerCase(),visible=choices.filter(c=>(!onlySelected||c.check?.checked)&&(c.title+' '+c.description).toLocaleLowerCase().includes(q));
    let group;
    for(const [index,choice] of visible.entries()){
      if(choice.group&&choice.group!==group){
        group=choice.group;
        el(list,'h3',group).className='resume-reference-group';
      }
      const row=el(list,'div');row.className='resume-reference-row';
      if(choice.check){row.classList.toggle('is-selected',choice.check.checked);row.append(choice.check);}
      else if(choice.referenced&&choice.sourceId){
        const locked=el(row,'input');locked.type='checkbox';locked.checked=true;locked.disabled=true;
        locked.setAttribute('aria-label','已引用 '+choice.title);row.dataset.sourceId=choice.sourceId;
      }
      const b=highlightSearch(el(row,'button'),choice.title,q);b.type='button';b.dataset.choice=String(choices.indexOf(choice));if(toggleRow&&choice.check){
        // Native checkbox activation owns the checked state and the change event.
        row.onclick=event=>{
          if(event.defaultPrevented||event.target.closest('input,select,textarea,a,label,button:not([data-choice]),[role=button],[contenteditable]'))return;
          choice.check.click();
        };
        choice.check.onfocus=()=>show(choice);
        b.onfocus=()=>show(choice);
      }else b.onclick=()=>show(choice);
      if(choice.referenced)el(row,'small','已引用');
      else if(choice.replace)el(row,'small','可更新');
      if(choice.check)choice.check.onchange=()=>{
        row.classList.toggle('is-selected',choice.check.checked);show(choice);
        onSelectionChange?.();
        if(onlySelected&&!choice.check.checked){
          const hadFocus=row.contains(document.activeElement);
          draw();
          if(hadFocus)(visible[index+1]?.check??visible[index-1]?.check??selectedToggle)?.focus();
        }
      };
    }
    layout.querySelector('.resume-reference-filter-empty')?.remove();
    list.hidden=detail.hidden=!visible.length;
    if(!visible.length)emptyState(layout,{title:onlySelected&&!q?'尚未选择资料':empty,heading:'h3',compact:true}).classList.add('resume-reference-filter-empty');
    show(visible.includes(active)?active:visible[0]);
  }
  search.oninput=draw;draw();return {refresh:draw,show};
}
