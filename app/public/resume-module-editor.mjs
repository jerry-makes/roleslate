// @ts-check
/** @import {ModuleDraft, EditorOptions, Revision} from '../../ui/src/ResumeModuleBody.ts' */
import {EXPERIENCE_SECTION} from './resume-experience-source.mjs';
import {ensureEditorSections} from './resume-document-state.mjs';
import {createAssetRows,createResumeFields,createEntryController,editedExperienceBullets,assembleResumeModule,duplicateResumeEntry,readEditorSections,filledResumeGroup,resumeEntryReveal} from './appearance-page.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {isResumePlaceholder,resumeAvatarGlyph} from './resume-avatar.mjs';
import {monthPicker,cropResumePhoto} from './resume-detail-controls.mjs';
import {moduleCollapse,revealResumeArea} from './resume-module-controls.mjs';
import {closeIcon,confirmAction,dropdownChevron,anchoredPopover} from './ui-surfaces.mjs';
import {cancelModuleReorder,setupModuleReorder} from './resume-module-reorder.mjs';
import {DATE_FORMATS,SECTION_LABELS,orderedResumeEntries} from '/resume-layout.mjs';

/** @param {HTMLElement} root @param {ModuleDraft} doc @param {EditorOptions} [options] */
export function renderModuleEditor(root,doc,{changed,previewOrder,editingId,readonly=false,independent=false,updatePersonal,referenceSection}=/** @type {EditorOptions} */({})){
  cancelModuleReorder(root);
  const {editingAssets,opened,initial,wasEmpty,optionalOpen,socialOpen}=readEditorSections(root);
  const items=new WeakMap();
  root.replaceChildren();
  const p=doc.presentation;
  /** @type {Readonly<Record<string,string>>} */
  const labels=SECTION_LABELS;
  ensureEditorSections(p);
  /** @template {keyof HTMLElementTagNameMap} K @param {HTMLElement} parent @param {K} tag @param {string} [text] */
  const node=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
  /** @param {HTMLElement} parent @param {string} label @param {()=>void} fn */
  const act=(parent,label,fn)=>{const b=node(parent,'button',label);b.type='button';b.className='secondary';b.disabled=readonly;b.onclick=async event=>{if(b.closest('summary')){event.preventDefault();event.stopPropagation();}if(/^删除(此段|这段教育|模块)/.test(label)&&!await confirmAction(label==='删除模块'?'从当前简历移除此模块？其他简历和个人资料源保持不变。':'仅删除当前简历中的这段内容？其他段落与共享资料保持不变。',{copyId:"P068",copyValues:{context:[['删除对象',label==='删除模块'?'当前模块':'当前段落']]}}))return;fn();};return b;};
  /** @param {Revision} [change] */
  const rerender=change=>{changed(change);renderModuleEditor(root,doc,{changed,previewOrder,editingId:change?.copyEntry?.to,readonly,independent,updatePersonal,referenceSection});};
  const form=createResumeFields({root,doc,readonly,independent,changed,monthPicker,formats:/** @type {[string,string][]} */(DATE_FORMATS)});
  const assetRow=createAssetRows({doc,form,items,editingAssets,editingId,readonly,independent,act,revealResumeArea,rerender});
  const revealEntry=resumeEntryReveal(root,reducedSurfaceMotion,revealResumeArea);
  /** @param {string[]} array @param {string} key */
  const remove=(array,key)=>array.filter(x=>x!==key);
  /** @type {ReturnType<typeof setupModuleReorder>|undefined} */
  let moveModule;
  for(const key of p.moduleOrder){
    if(p.deletedSections.includes(key))continue;
    const box=node(root,'details');box.className='resume-module';box.dataset.module=key;box.open=opened.has(key)||initial&&key==='basics';box.classList.toggle('resume-module-hidden',p.hiddenSections.includes(key));
    const summary=node(box,'summary');
    const toggle=moduleCollapse(box,summary,open=>{
      syncFold(open);
      if(open)revealResumeArea(body,{heading:summary,duration:280});
    });
    const syncFold=form.heading(summary,{
      box, section:key, initialTitle:p.sectionTitles[key]||(key==='basics'?'基本信息':labels[key]),
      hidden:p.hiddenSections.includes(key), referenceName:labels[key],
      reference:key==='basics'?updatePersonal:key!=='summary'&&referenceSection?()=>referenceSection(key):undefined,
      closeIcon, removeSurface,
      renamed(name){
        p.sectionTitles[key]=name;
        changed();
      },
      setHidden(value){
        p.hiddenSections=value?[...new Set([...p.hiddenSections,key])]:remove(p.hiddenSections,key);
        rerender();
      },
      move:step=>moveModule?.(box,step), toggle, chevron:dropdownChevron,
    });
    const body=node(box,'div');body.className='resume-module-body';
    const bottomActions=node(box,'div');bottomActions.className='resume-module-actions';
    if(key==='basics'){
      const fields=node(box,'div');fields.className='resume-fields';
      const intentGroup=node(box,'section');intentGroup.className='resume-basic-group';
      node(intentGroup,'h3','求职意向');
      const intent=node(intentGroup,'div');intent.className='resume-fields';
      const socialGroup=node(box,'details');socialGroup.className='resume-basic-group resume-optional-fields resume-social';
      node(socialGroup,'summary','社交与作品').append(dropdownChevron());
      const social=node(socialGroup,'div');social.className='resume-fields';
      const optional=node(box,'details');optional.className='resume-basic-group resume-optional-fields';optional.open=optionalOpen;
      node(optional,'summary','其他资料（选填）').append(dropdownChevron());
      const personal=node(optional,'div');personal.className='resume-fields';
      for(const group of [socialGroup,optional]){
        const heading=/** @type {HTMLElement} */(group.querySelector('summary'));
        moduleCollapse(group,heading,open=>{
          if(open)revealResumeArea(/** @type {HTMLElement} */(heading.nextElementSibling),{heading,duration:280});
        });
      }
      form.basics(fields,intent,social,personal,()=>{
        socialGroup.open=socialOpen||initial&&filledResumeGroup(socialGroup);
        optional.open=optionalOpen||initial&&filledResumeGroup(optional);
      });
      const basic=node(box,'div');basic.className='resume-basic-layout';basic.append(fields);const photoPanel=node(basic,'div');photoPanel.className='resume-photo-control';
      form.photo(photoPanel,{
        src:isResumePlaceholder(doc.basics?.photo)?undefined:doc.basics.photo,
        placeholder(host){if(host&&!host.firstChild)host.innerHTML=resumeAvatarGlyph;},
        crop:cropResumePhoto, popover:anchoredPopover,
        markInput:()=>changed({editedField:undefined}),
        apply(value){
          if(value&&!root.isConnected)return;
          doc.basics.photo=value;
          rerender({editedField:{path:['basics','photo']}});
          if(!value)/** @type {HTMLInputElement|null} */(root.querySelector('.resume-photo-control input[type=file]'))?.focus({preventScroll:true});
        },
      });
      box.insertBefore(basic,body.nextSibling);
    }else if(key==='education'){
      doc.basics??={};doc.basics.education??=[];
      const education=()=>/** @type {NonNullable<ModuleDraft['basics']['education']>} */(doc.basics.education);
      for(const [i,e]of doc.basics.education.entries()){
        const entry=node(box,'div');items.set(entry,e);if(e.id)entry.dataset.sourceId=e.id;entry.className='resume-item';node(entry,'h3','第 '+(i+1)+' 段教育经历');
        const fields=node(entry,'div');fields.className='resume-fields';
        form.education(fields,e);
        act(entry,'删除这段教育',()=>{education().splice(education().indexOf(e),1);rerender();});
      }
      act(bottomActions,'＋ 添加教育经历',()=>{education().push({institution:'',major:'',degree:'',start:'',end:''});rerender();revealEntry(key);});
    }else{
      const authored=(doc.manualEntries??[]).filter(e=>e.section===key);
      for(const e of authored){
        const asset=key==='skills'||key==='certificates'?assetRow(box,key,e,true):null;
        const entry=asset?.panel??node(box,'div');
        if(!asset){items.set(entry,e);entry.className='resume-item';entry.dataset.manualId=e.id;}
        const actions=node(entry,'div');actions.className='resume-tools';
        form.authored(entry,key,e,actions);
        act(actions,'复制段落',()=>{const id=duplicateResumeEntry(doc,key,e);rerender({copyEntry:{from:e.id,to:id}});revealEntry(key,id);});act(asset?.actions??actions,'删除此段',()=>{doc.manualEntries=doc.manualEntries.filter(x=>x.id!==e.id);rerender();});
      }
      const factual=(doc.experiences??[]).filter(e=>!p.hiddenExperienceIds.includes(e.experienceId)&&EXPERIENCE_SECTION[e.kind]===key);
      const insertion=box.querySelector('.resume-item');let number=0;
      for(const e of factual){const entry=node(box,'div');entry.className='resume-item';items.set(entry,e);entry.dataset.experienceId=e.experienceId;if(insertion)box.insertBefore(entry,insertion);number++;node(entry,'h3',e.title||labels[key]);
        const savedBullets = e.bullets;
        const savedText = savedBullets.map(bullet => bullet.text).join('\n');
        form.reference(entry,key,e,savedText,value=>{
          e.bullets = value === savedText ? savedBullets : editedExperienceBullets(value, e.bullets);
        });
        act(entry,'删除此段',()=>{doc.experiences=doc.experiences.filter(x=>x!==e);p.hiddenExperienceIds=remove(p.hiddenExperienceIds,e.experienceId);rerender();});
      }
      if(key==='skills'||key==='certificates'){
        for(const item of doc[key]??[])assetRow(box,key,item,false);
      }else for(const [i,e]of authored.entries()){const title=document.createElement('h3');title.textContent='第 '+(number+i+1)+' 段'+labels[key];box.querySelector('[data-manual-id="'+e.id+'"]')?.prepend(title);}
      if(key==='summary')form.summary(body);
      if(key!=='summary')act(bottomActions,'＋ 添加'+(key==='summary'?'真实自我评价':key==='work'?'一段实习 / 工作':key==='project'?'一段项目经历':key==='campus'?'一段校园经历':key==='certificates'?'证书或荣誉':key==='skills'?'技能与工具':'一段内容'),()=>{doc.manualEntries??=[];const id=crypto.randomUUID();doc.manualEntries.push({id,section:key,source:'user_authored',title:'',body:'',details:{}});rerender();revealEntry(key,id);});
    }
    assembleResumeModule({key,box,body,summary,bottomActions,doc,initial,wasEmpty,items,form,readonly,order:orderedResumeEntries});
  }

  const deleted=p.deletedSections;
  const restoreRow=deleted.length?document.createElement('div'):null;
  if(restoreRow){
    restoreRow.className='resume-tools';
    form.restoredSections(restoreRow,deleted,key=>p.sectionTitles[key]||(key==='basics'?'个人信息':labels[key]),key=>{
      p.deletedSections=remove(p.deletedSections,key);
      rerender();
      const restored=/** @type {HTMLDetailsElement|null} */(root.querySelector('[data-module="'+key+'"]'));
      if(restored){
        restored.open=true;
        revealResumeArea(/** @type {HTMLElement} */(restored.querySelector('.resume-module-body')),{
          heading:/** @type {HTMLElement} */(restored.querySelector('summary')),duration:280
        });
      }
    });
  }
  form.mount();
  if(!readonly){
    const moveEntries=createEntryController(doc,items,previewOrder,changed);
    moveModule=setupModuleReorder(root,p,()=>changed(),moveEntries);
  }
  if(restoreRow)root.append(restoreRow);
}
