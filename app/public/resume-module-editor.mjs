import {reducedSurfaceMotion} from './surface-motion.mjs';
import {isResumePlaceholder,resumeAvatarGlyph} from './resume-avatar.mjs';
import {monthPicker,cropResumePhoto} from './resume-detail-controls.mjs';
import {moduleIcon,renameModule,moduleCollapse,revealResumeArea} from './resume-module-controls.mjs';
import {confirmAction,dropdownChevron,anchoredPopover} from './ui-surfaces.mjs';
import {cancelModuleReorder,setupModuleReorder} from './resume-module-reorder.mjs';
import {DATE_FORMATS,SECTIONS,SECTION_LABELS,orderedResumeEntries} from '/resume-layout.mjs';

function editedExperienceBullets(value, previous) {
  if (!value.trim()) return [];
  // Keep blank lines in the draft. A long paste still fits the existing 100-item document format.
  const lines = value.split('\n');
  const paragraphs = [];
  let start = 0;
  for (let end = 0; end < lines.length && paragraphs.length < 100; end++) {
    if (!lines[end].trim()) continue;
    paragraphs.push(lines.slice(start, end + 1).join('\n'));
    start = end + 1;
  }
  if (start < lines.length) paragraphs[paragraphs.length - 1] += '\n' + lines.slice(start).join('\n');

  // Unchanged lines keep their identifiers. New user wording doesn't claim evidence from the profile.
  const available = [...previous];
  return paragraphs.map(text => {
    const index = available.findIndex(bullet => bullet.text === text);
    if (index >= 0) return available.splice(index, 1)[0];
    return {id: crypto.randomUUID(), text, evidenceIds: [], edited: true};
  });
}

export function renderModuleEditor(root,doc,{changed,previewOrder,editingId,readonly=false,independent=false,updatePersonal,referenceSection}={}){
  cancelModuleReorder(root);
  const editingAssets=new Set([...root.querySelectorAll('.resume-asset[data-editing]')].map(n=>n.dataset.assetKey));
  const items=new WeakMap();
  const opened=new Set([...root.querySelectorAll('.resume-module[open]')].map(n=>n.dataset.module)),initial=!root.children.length;
  const wasEmpty=new Set([...root.querySelectorAll('.resume-module[data-empty]')].map(n=>n.dataset.module));
  const optionalOpen=!!root.querySelector('.resume-optional-fields:not(.resume-social)[open]');
  const socialOpen=!!root.querySelector('.resume-social[open]');
  const filled=group=>[...group.querySelectorAll('input:not([type=checkbox]):not([type=file]),textarea')].some(n=>n.value.trim());
  root.replaceChildren();const p=doc.presentation,order=p.moduleOrder??['basics',...p.sectionOrder];
  p.moduleOrder=[...new Set([...order,'basics',...SECTIONS])];p.sectionTitles??={};p.deletedSections??=[];
  const node=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
  const act=(parent,label,fn)=>{const b=node(parent,'button',label);b.type='button';b.className='secondary';b.disabled=readonly;b.onclick=async event=>{if(b.closest('summary')){event.preventDefault();event.stopPropagation();}if(/^删除(此段|这段教育|模块)/.test(label)&&!await confirmAction(label==='删除模块'?'从当前简历移除此模块？其他简历和个人资料源保持不变。':'仅删除当前简历中的这段内容？其他段落与共享资料保持不变。',{copyId:"P068",copyValues:{context:[['删除对象',label==='删除模块'?'当前模块':'当前段落']]}}))return;fn();};return b;};
  const rerender=change=>{changed(change);renderModuleEditor(root,doc,{changed,previewOrder,editingId:change?.copyEntry?.to,readonly,independent,updatePersonal,referenceSection});};
  const input=(parent,label,value,set,{area=false,placeholder='',reference}={})=>{const l=node(parent,'label',label),n=node(l,area?'textarea':'input');n.value=value??'';if(placeholder)n.placeholder=placeholder.replace(/[，；;]?可留空[。；;]?/g,'').trim();n.disabled=readonly;n.oninput=()=>{set(n.value);changed({editedField:reference});};if(area)n.rows=3;if(label==='预计毕业年月')n.dataset.calendarKind='month';if(/开始|结束|获得日期/.test(label)){
      monthPicker(n,label,readonly);
      const wrap=document.createElement('div');wrap.className='resume-date-field';l.before(wrap);wrap.append(l);
      const header=document.createElement('div');header.className='resume-date-heading';l.before(header);const caption=node(header,'span');caption.append(l.firstChild);
      if(!/结束|获得日期/.test(label))return n;
      const select=node(header,'select');select.className='resume-inline-date-format';select.setAttribute('aria-label','日期显示格式');for(const [id,text]of DATE_FORMATS)select.append(new Option(text,id));if(!DATE_FORMATS.some(([id])=>id===p.dateFormat)){const old=new Option('沿用旧格式',p.dateFormat??'original');old.hidden=true;old.disabled=true;select.prepend(old);}select.value=p.dateFormat??'original';select.disabled=readonly;select.onchange=()=>{if(select.value==='original')delete p.dateFormat;else p.dateFormat=select.value;for(const other of root.querySelectorAll('.resume-inline-date-format'))other.value=select.value;changed();};}return n;};
  function assetRow(parent,key,item,manual){
    const row=node(parent,'div');row.className='resume-asset '+(manual?'resume-item':'resume-selected-fact');
    const main=node(row,'div');main.className='resume-asset-main';
    const copy=node(main,'div');copy.className='resume-asset-copy';
    const actions=node(main,'div');actions.className='resume-asset-actions';
    function describe(){
      const title=manual?item.title:item.name;
      const detail=manual?item.body:item.description;
      const issuer=manual?item.details?.role:item.issuer, date=manual?item.details?.start:item.date;
      const info=key==='certificates'?[issuer,date].filter(Boolean).join(' · '):'';
      copy.replaceChildren();
      if(title)node(copy,'strong',title);
      if(info)node(copy,'span',info);
      if(detail)node(copy,title?'span':'strong',detail);
      if(!copy.childElementCount)node(copy,'strong',key==='skills'?'技能名称':'证书或荣誉名称');
    }
    items.set(row,item);
    row.dataset.assetKey=key+':'+(manual?'m:':'r:')+item.id;
    if(manual)row.dataset.manualId=item.id;
    else row.dataset.sourceId=item.id;
    if(!manual&&!independent){
      describe();
      act(actions,'移除',()=>{doc[key]=doc[key].filter(x=>x!==item);rerender();});
      return;
    }
    const fold=node(row,'div');fold.className='resume-asset-fold';
    const clip=node(fold,'div');clip.className='resume-asset-clip';
    const panel=node(clip,'div');panel.className='resume-asset-fields';
    const edit=act(actions,'编辑',()=>{
      const open=!row.hasAttribute('data-editing');
      expand(open);
      if(open)revealResumeArea(panel,{heading:main,focus:panel.querySelector('input'),duration:200});
    });
    function expand(open){
      row.toggleAttribute('data-editing',open);
      fold.inert=!open;
      // The month picker commits directly to its field, without a bubbling event.
      describe();
      edit.textContent=open?'收起':'编辑';edit.setAttribute('aria-expanded',String(open));
    }
    panel.addEventListener('input',describe);
    if(!manual){
      // Edit the document snapshot, never the profile record behind this source ID.
      input(panel,key==='skills'?'技能名称':'证书或荣誉名称',item.name,v=>item.name=v);
      if(key==='certificates'){
        const pair=node(panel,'div');pair.className='resume-fields';
        input(pair,'颁发机构',item.issuer,v=>item.issuer=v);
        input(pair,'获得日期',item.date,v=>item.date=v);
      }
      input(panel,'内容',item.description,v=>item.description=v,{area:true});
      act(actions,'移除',()=>{
        doc[key]=doc[key].filter(x=>x!==item);
        if(key==='skills')p.hiddenSkillIds=remove(p.hiddenSkillIds,item.id);
        rerender();
      });
    }
    expand(!readonly&&(editingAssets.has(row.dataset.assetKey)||manual&&item.id===editingId||manual&&![item.title,item.body,item.details?.role,item.details?.start].some(Boolean)));
    return {panel,actions};
  }
  function revealEntry(key,id){
    const section=root.querySelector('[data-module="'+key+'"]');
    const card=id?section.querySelector('[data-manual-id="'+CSS.escape(id)+'"]'):Array.from(section.querySelectorAll('.resume-item')).at(-1);
    if(!card)return;
    // Only the newly authored card moves, never every card rebuilt by rerender().
    if(!reducedSurfaceMotion())card.animate([{opacity:.3,translate:'0 7px'},{opacity:1,translate:'0 0'}],
      {duration:205,easing:'ease-out',id:key==='skills'?'resume-skill-in':'resume-entry-in'});
    revealResumeArea(card,{focus:card.querySelector('input,textarea')});
  }
  const remove=(array,key)=>array.filter(x=>x!==key);
  let moveModule;
  for(const key of p.moduleOrder){
    if(p.deletedSections.includes(key))continue;
    const box=node(root,'details');box.className='resume-module';box.dataset.module=key;box.open=opened.has(key)||initial&&key==='basics';box.classList.toggle('resume-module-hidden',p.hiddenSections.includes(key));
    const summary=node(box,'summary'),headingGroup=node(summary,'span'),heading=node(headingGroup,'span',p.sectionTitles[key]||(key==='basics'?'基本信息':SECTION_LABELS[key]));headingGroup.className='resume-module-heading';heading.className='resume-module-title';
    if(key!=='basics'&&key!=='summary'&&referenceSection){const source=act(headingGroup,'从我的经历引用',()=>referenceSection(key));source.setAttribute('aria-label','引用'+SECTION_LABELS[key]);source.title='从我的经历引用'+SECTION_LABELS[key];source.className='resume-module-reference';}
    if(key==='basics'&&updatePersonal){const update=act(headingGroup,'从我的经历引用',updatePersonal);update.id='resume-update-personal';update.className='resume-module-reference';}
    const toolbar=node(summary,'span');toolbar.className='resume-module-tools';
    headingGroup.prepend(moduleIcon(key));
    const rename=act(headingGroup,'修改模块名称',()=>renameModule({key,value:heading.textContent,opener:rename,apply:value=>{p.sectionTitles[key]=value;heading.textContent=value;up.setAttribute('aria-label','上移'+value);down.setAttribute('aria-label','下移'+value);hidden.setAttribute('aria-label','隐藏'+value);rename.setAttribute('aria-label','修改'+value+'模块名称');syncFold();changed();}}));rename.className='resume-module-rename';rename.setAttribute('aria-label','修改'+heading.textContent+'模块名称');rename.title='修改模块名称';rename.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5Z"/></svg>';
    const hiddenBadge=node(headingGroup,'small','已隐藏');hiddenBadge.className='resume-hidden-badge';hiddenBadge.hidden=!p.hiddenSections.includes(key);
    const moduleReference=headingGroup.querySelector('.resume-module-reference');if(moduleReference)headingGroup.append(moduleReference);
    const visibility=node(toolbar,'label');visibility.className='resume-module-visibility';const hidden=node(visibility,'input');hidden.type='checkbox';hidden.checked=p.hiddenSections.includes(key);hidden.disabled=readonly;hidden.setAttribute('aria-label','隐藏'+heading.textContent);node(visibility,'span','隐藏');hidden.onclick=e=>e.stopPropagation();hidden.onchange=()=>{p.hiddenSections=hidden.checked?[...new Set([...p.hiddenSections,key])]:remove(p.hiddenSections,key);rerender();};visibility.onclick=e=>e.stopPropagation();
    const up=act(toolbar,'↑',()=>moveModule?.(box,-1));up.setAttribute('aria-label','上移'+heading.textContent);up.dataset.moduleMove='up';
    const down=act(toolbar,'↓',()=>moveModule?.(box,1));down.setAttribute('aria-label','下移'+heading.textContent);down.dataset.moduleMove='down';
    const paths={'修改模块名称':'M13 5l6 6M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5ZM13 20h7','隐藏':'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7ZM3 3l18 18','显示':'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z','↑':'M6 3h12M12 21V8m-5 5 5-5 5 5','↓':'M6 21h12M12 3v13m-5-5 5 5 5-5','删除模块':'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'};
    for(const b of toolbar.querySelectorAll('button[data-module-move]')){const label=b.textContent;b.setAttribute('aria-label',b.getAttribute('aria-label')||label);b.title=b.getAttribute('aria-label');b.textContent='';b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[label]+'"/></svg>';}
    let toggle;const fold=act(toolbar,'折叠'+heading.textContent,()=>toggle());fold.classList.add('resume-module-fold');fold.replaceChildren(dropdownChevron());const syncFold=(open=box.open)=>{fold.title=(open?'折叠':'展开')+heading.textContent;fold.setAttribute('aria-label',fold.title);fold.setAttribute('aria-expanded',String(open));};box.addEventListener('toggle',()=>{if(!box.getAnimations().length)syncFold();});syncFold();toggle=moduleCollapse(box,summary,open=>{
      syncFold(open);
      if(open)revealResumeArea(body,{heading:summary,duration:280});
    });
    const body=node(box,'div');body.className='resume-module-body';
    const bottomActions=node(box,'div');bottomActions.className='resume-module-actions';
    if(key==='basics'){
      const fields=node(box,'div');fields.className='resume-fields';
      for(const [field,label,example]of [['name','姓名','如：林知行'],['phone','电话','如：138 0000 0000'],['email','邮箱','如：name@example.com'],['location','现居城市','如：杭州']])input(fields,label,doc.basics?.[field],v=>{doc.basics??={};doc.basics[field]=v;if(["phone","email"].includes(field))doc.basics.contact=[doc.basics.phone,doc.basics.email].filter(Boolean).join(' · ');},{placeholder:example,reference:{path:['basics',field]}});
      const intentGroup=node(box,'section');intentGroup.className='resume-basic-group';node(intentGroup,'h3','求职意向');const intent=node(intentGroup,'div');intent.className='resume-fields';input(intent,'期望岗位',doc.targetRole,v=>doc.targetRole=v,{placeholder:'例如：产品运营 / 前端开发',reference:{path:['targetRole']}});
      for(const [f,l,h]of [['expectedCity','意向城市','例如：杭州 / 上海'],['employmentType','岗位类型','例如：实习 / 全职'],['availability','到岗时间','例如：两周内']])input(intent,l,doc.basics?.[f],v=>doc.basics[f]=v,{placeholder:h,reference:{path:['basics',f]}});const socialGroup=node(box,'details');socialGroup.className='resume-basic-group resume-optional-fields resume-social';node(socialGroup,'summary','社交与作品').append(dropdownChevron());const social=node(socialGroup,'div');social.className='resume-fields';for(const [f,l,h]of [['website','个人网站','作品集或个人网站网址'],['github','GitHub','例如：https://github.com/你的账号'],['wechat','微信','可留空'],['linkedin','LinkedIn','你的LinkedIn主页'],['portfolio','其他作品链接','保留的作品集网址']])input(social,l,doc.basics?.[f],v=>doc.basics[f]=v,{placeholder:h,reference:{path:['basics',f]}});
      const optional=node(box,'details');optional.className='resume-basic-group resume-optional-fields';optional.open=optionalOpen;node(optional,'summary','其他资料（选填）').append(dropdownChevron());const personal=node(optional,'div');personal.className='resume-fields';input(personal,'性别',doc.basics?.gender,v=>doc.basics.gender=v,{placeholder:'例如：女',reference:{path:['basics','gender']}});const birth=input(personal,'生日',doc.basics?.birthDate,v=>doc.basics.birthDate=v,{reference:{path:['basics','birthDate']}});birth.type='date';const month=input(personal,'出生年月',doc.basics?.birthMonth,v=>doc.basics.birthMonth=v,{placeholder:'如：2003-06',reference:{path:['basics','birthMonth']}});month.type='month';for(const [f,l,h]of [['hometown','籍贯','如：浙江杭州'],['languages','语言','如：英语 CET-6，可进行日常沟通'],['height','身高','如：170 cm'],['weight','体重','如：60 kg'],['ethnicity','民族','如：汉族，可留空'],['politicalStatus','政治面貌','如：共青团员，可留空'],['maritalStatus','婚姻状态','如：未婚，可留空']])input(personal,l,doc.basics?.[f],v=>doc.basics[f]=v,{placeholder:h,reference:{path:['basics',f]}});if(doc.basics?.birthYear&&!doc.basics.birthMonth)input(personal,'原出生年份（保留年精度）',doc.basics.birthYear,v=>doc.basics.birthYear=v,{placeholder:'如：2003'});
      for(const group of [socialGroup,optional]){
        const heading=group.querySelector('summary');
        moduleCollapse(group,heading,open=>{
          if(open)revealResumeArea(heading.nextElementSibling,{heading,duration:280});
        });
      }
      socialGroup.open=socialOpen||initial&&filled(socialGroup);
      optional.open=optionalOpen||initial&&filled(optional);
      const basic=node(box,'div');basic.className='resume-basic-layout';basic.append(fields);const photoPanel=node(basic,'div');photoPanel.className='resume-photo-control';
      const thumbnail=node(photoPanel,!isResumePlaceholder(doc.basics?.photo)?'img':'div');thumbnail.className='resume-photo-thumb';if(!isResumePlaceholder(doc.basics?.photo)){thumbnail.src=doc.basics.photo;thumbnail.alt='当前简历照片';}else{thumbnail.innerHTML=resumeAvatarGlyph;thumbnail.classList.add('resume-photo-placeholder');thumbnail.setAttribute('aria-label','未上传照片');}
      const photo=input(photoPanel,isResumePlaceholder(doc.basics?.photo)?'上传照片':'更换照片','',()=>{});photo.setAttribute('aria-label','照片（选填，PNG/JPEG，200KB以内）');photo.type='file';photo.accept='image/png,image/jpeg';photo.parentElement.classList.add('resume-upload-button');photo.parentElement.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18H5a4 4 0 0 1-1-7.9A7 7 0 0 1 17 8a5 5 0 0 1 2 10h-2M12 21V11m-4 4 4-4 4 4"/></svg>');photo.setAttribute('aria-label','上传简历照片');photo.onchange=async()=>{const f=photo.files[0];photo.value='';if(!f)return;const result=await cropResumePhoto(f);if(result&&root.isConnected&&photo.isConnected){doc.basics.photo=result;rerender({editedField:{path:['basics','photo']}});}};
      if(independent&&!readonly&&!isResumePlaceholder(doc.basics?.photo)){
        thumbnail.tabIndex=0;thumbnail.draggable=false;thumbnail.title='右键打开照片选项';
        const menu=node(photoPanel,'div');menu.className='resume-photo-menu';
        const options=anchoredPopover(thumbnail,menu,{width:144,above:false,sideMenu:true});
        const removePhoto=act(menu,'删除照片',()=>{
          options.hide();
          doc.basics.photo='';rerender({editedField:{path:['basics','photo']}});
          root.querySelector('.resume-photo-control input[type=file]')?.focus({preventScroll:true});
        });
        const showOptions=event=>{
          event.preventDefault();event.stopPropagation();
          thumbnail.focus({preventScroll:true});
          if(!menu.matches(':popover-open'))options.show();
          removePhoto.focus({preventScroll:true});
        };
        photoPanel.addEventListener('contextmenu',showOptions);
        thumbnail.addEventListener('keydown',event=>{
          if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')||event.key==='Enter'||event.key===' ')showOptions(event);
        });
      }
      box.insertBefore(basic,body.nextSibling);
    }else if(key==='education'){
      doc.basics??={};doc.basics.education??=[];
      for(const [i,e]of doc.basics.education.entries()){
        const entry=node(box,'div');items.set(entry,e);if(e.id)entry.dataset.sourceId=e.id;entry.className='resume-item';node(entry,'h3','第 '+(i+1)+' 段教育经历');
        const fields=node(entry,'div');fields.className='resume-fields';
        for(const [f,l,h]of [['institution','学校','如：江南信息大学'],['major','专业','如：信息管理与信息系统'],['degree','学历','如：本科'],['title','教育经历名称','如：本科教育'],['start','开始年月','如：2022-09'],['end','结束年月','如：2026-06'],...(e.expectedGraduation?[['expectedGraduation','预计毕业年月','']]:[]),['location','地点',''],['courses','课程 / 教育说明','如：统计学、数据库原理；补充真实课程与学习成果，可留空。']]){const n=input(fields,l,e[f],v=>e[f]=v,{placeholder:h,area:f==='courses',reference:{educationId:e.id,path:[f]}});if(f==='courses')n.parentElement.style.gridColumn='1 / -1';}
        act(entry,'删除这段教育',()=>{doc.basics.education.splice(doc.basics.education.indexOf(e),1);rerender();});
      }
      act(bottomActions,'＋ 添加教育经历',()=>{doc.basics.education.push({institution:'',major:'',degree:'',start:'',end:''});rerender();revealEntry(key);});
    }else{
      const authored=(doc.manualEntries??[]).filter(e=>e.section===key);
      for(const e of authored){
        const asset=['skills','certificates'].includes(key)?assetRow(box,key,e,true):null;
        const entry=asset?.panel??node(box,'div');
        if(!asset){items.set(entry,e);entry.className='resume-item';entry.dataset.manualId=e.id;}
        input(entry,key==='skills'?'技能名称':key==='certificates'?'证书或荣誉名称':key==='summary'?'标题':'经历 / 事项名称',e.title,v=>e.title=v,{placeholder:key==='project'?'例如：真实项目名称':'填写真实内容',reference:{entryId:e.id,path:['title']}});
        if(!['skills','summary','certificates'].includes(key)){const pair=node(entry,'div');pair.className='resume-fields';for(const [f,l,h]of [['institution','单位 / 组织','例如：企业或校园组织'],['role','角色','例如：实习生 / 项目成员'],['start','开始时间','例如：2025-07'],['end','结束时间','例如：2025-09'],...(['work','project'].includes(key)?[['location','地点','']]:[])])input(pair,l,e.details[f],v=>e.details[f]=v,{placeholder:h,reference:{entryId:e.id,path:['details',f]}});}
        if(key==='certificates'){const pair=node(entry,'div');pair.className='resume-fields';for(const [f,l,h]of [['role','颁发机构','如：全国大学英语考试委员会'],['start','获得日期','如：2025-06']])input(pair,l,e.details[f],v=>e.details[f]=v,{placeholder:h,reference:{entryId:e.id,path:['details',f]}});}
        input(entry,'内容',e.body,v=>e.body=v,{area:true,placeholder:asset?'': '描述真实职责、采取的行动与可核实的成果；每行一个要点，选填项可留空。',reference:{entryId:e.id,path:['body']}});
        const actions=node(entry,'div');actions.className='resume-tools';act(actions,'复制段落',()=>{const id=crypto.randomUUID();
          const order=p.entryOrder?.[key],index=order?.indexOf('m:'+e.id);
          if(index>=0)order.splice(index+1,0,'m:'+id);
          doc.manualEntries.splice(doc.manualEntries.indexOf(e)+1,0,{...structuredClone(e),id});rerender({copyEntry:{from:e.id,to:id}});revealEntry(key,id);});act(asset?.actions??actions,'删除此段',()=>{doc.manualEntries=doc.manualEntries.filter(x=>x.id!==e.id);rerender();});
      }
      const factual=(doc.experiences??[]).filter(e=>!p.hiddenExperienceIds.includes(e.experienceId)&&({work:'work',internship:'work',project:'project',campus:'campus',organization:'campus',competition:'other',other:'other'}[e.kind]===key));
      const insertion=box.querySelector('.resume-item');let number=0;
      for(const e of factual){const entry=node(box,'div');entry.className='resume-item';items.set(entry,e);entry.dataset.experienceId=e.experienceId;if(insertion)box.insertBefore(entry,insertion);number++;node(entry,'h3',e.title||SECTION_LABELS[key]);const fields=node(entry,'div');fields.className='resume-fields';
        if(independent)input(fields,'经历名称',e.title,v=>e.title=v);
        for(const [f,l,h]of [['institution',key==='project'?'项目 / 机构':'公司 / 组织','如：星舟科技'],['role','职位 / 角色','如：产品运营实习生'],['start','开始年月','如：2025-07'],['end','结束年月','如：2025-10'],...(['work','project'].includes(key)?[['location','地点','']]:[])]){const n=input(fields,l,e.resumeDetails?.[f],v=>{if(independent){e.resumeDetails??={};e.resumeDetails[f]=v;}},{placeholder:h});n.readOnly=!independent;}
        const savedBullets = e.bullets;
        const savedText = savedBullets.map(bullet => bullet.text).join('\n');
        const body = input(entry, '', savedText, value => {
          e.bullets = value === savedText ? savedBullets : editedExperienceBullets(value, e.bullets);
        }, {area: true});
        body.setAttribute('aria-label', e.title + '，内容');
        act(entry,'删除此段',()=>{doc.experiences=doc.experiences.filter(x=>x!==e);p.hiddenExperienceIds=remove(p.hiddenExperienceIds,e.experienceId);rerender();});
      }
      if(key==='skills'||key==='certificates'){
        for(const item of doc[key]??[])assetRow(box,key,item,false);
      }else for(const [i,e]of authored.entries()){const title=document.createElement('h3');title.textContent='第 '+(number+i+1)+' 段'+SECTION_LABELS[key];box.querySelector('[data-manual-id="'+e.id+'"]')?.prepend(title);}
      if(key==='summary')input(box,'个人优势',doc.summary,v=>doc.summary=v,{area:true,placeholder:'结合真实经历，简述你的能力和适合的岗位。',reference:{path:['summary']}});
      if(key!=='summary')act(bottomActions,'＋ 添加'+(key==='summary'?'真实自我评价':key==='work'?'一段实习 / 工作':key==='project'?'一段项目经历':key==='campus'?'一段校园经历':key==='certificates'?'证书或荣誉':key==='skills'?'技能与工具':'一段内容'),()=>{doc.manualEntries??=[];const id=crypto.randomUUID();doc.manualEntries.push({id,section:key,source:'user_authored',title:'',body:'',details:{}});rerender();revealEntry(key,id);});
    }
    if(key!=='basics'){
      const hasContent=!!box.querySelector('.resume-item,.resume-selected-fact')||filled(box);
      box.toggleAttribute('data-empty',!hasContent);
      if(hasContent&&(initial||wasEmpty.has(key))){box.open=true;syncFold();}
    }
    for(const child of [...box.children])if(child!==summary&&child!==body&&child!==bottomActions)body.append(child);if(bottomActions.children.length)body.append(bottomActions);else bottomActions.remove();
    for(const entry of body.querySelectorAll(':scope>.resume-item')){const h=entry.querySelector(':scope>h3'),del=[...entry.querySelectorAll(':scope>button,:scope>.resume-tools>button')].find(b=>/^删除/.test(b.textContent));if(h&&del){const head=document.createElement('div');head.className='resume-entry-heading';entry.prepend(head);head.append(h,del);del.setAttribute('aria-label',del.textContent);del.title=del.textContent;del.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15"/></svg>';}}
    if(key==='summary'||key==='basics')continue;
    const cards=[...body.children].filter(n=>items.has(n));
    if(cards.length<2)continue;
    if(key!=='education'){
      cards.sort((a,b)=>Number(!!a.dataset.manualId)-Number(!!b.dataset.manualId));
      orderedResumeEntries(p,key,cards,token);
      for(const card of cards)body.insertBefore(card,bottomActions.parentElement?bottomActions:null);
    }
    numberEntries(cards);
    if(!readonly)for(const card of cards){
      card.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
      card.tabIndex=0;
    }
  }

  function token(card){
    const {manualId,sourceId,experienceId}=card.dataset;
    return manualId?'m:'+manualId:'r:'+(sourceId??experienceId);
  }
  function numberEntries(cards){
    cards.forEach((card,i)=>{
      const title=card.querySelector('.resume-entry-heading h3');
      if(title&&!card.dataset.experienceId)title.textContent=title.textContent.replace(/^第 \d+ 段/,'第 '+(i+1)+' 段');
    });
  }
  function moveEntries(cards,phase){
    numberEntries(cards);
    if(phase==='cancel'){previewOrder?.(null);return;}
    const key=cards[0].closest('.resume-module').dataset.module;
    const next={...doc,presentation:{...p}};
    if(key==='education')next.basics={...doc.basics,education:cards.map(c=>items.get(c))};
    else{
      // Update only this section's slots. The merge order is needed only when
      // rows from two different collections are interleaved.
      for(const field of ['manualEntries',key==='skills'||key==='certificates'?key:'experiences']){
        const rows=cards.filter(c=>Boolean(c.dataset.manualId)===(field==='manualEntries')).map(c=>items.get(c));
        if(!rows.length)continue;
        const moved=new Set(rows);
        let index=0;
        next[field]=doc[field].map(item=>moved.has(item)?rows[index++]:item);
      }
      if(cards.some(c=>c.dataset.manualId)&&cards.some(c=>!c.dataset.manualId)||p.entryOrder?.[key])
        next.presentation.entryOrder={...p.entryOrder,[key]:cards.map(token)};
    }
    if(phase==='preview'){previewOrder?.(next);return;}
    Object.assign(p,next.presentation);
    Object.assign(doc,next,{presentation:p});
    previewOrder?.(null);
    changed();
  }
  if(!readonly)moveModule=setupModuleReorder(root,p,()=>changed(),moveEntries);
  const deleted=p.deletedSections;if(deleted.length){const row=node(root,'div');row.className='resume-tools';for(const key of deleted)act(row,'恢复'+(p.sectionTitles[key]||(key==='basics'?'个人信息':SECTION_LABELS[key])),()=>{p.deletedSections=remove(p.deletedSections,key);rerender();
    const restored=root.querySelector('[data-module="'+key+'"]');
    if(restored){
      restored.open=true;
      revealResumeArea(restored.querySelector('.resume-module-body'),{heading:restored.querySelector('summary'),duration:280});
    }});}
}
