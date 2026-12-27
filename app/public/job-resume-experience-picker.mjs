// @ts-check
/** @typedef {import('../independent-resume-contract').MaterialRow} MaterialRow */
/** @typedef {import('../independent-resume-contract').Selection} Selection */
/** @typedef {import('../independent-resume-contract').MaterialProfile} MaterialProfile */
/** @typedef {import('../independent-resume-contract').AvailableExperience} AvailableExperience */
import {jobResumeMaterialGroups} from './job-resume-experience-selection.mjs';
import {RESUME_SECTION_LIMITS} from './resume-experience-source.mjs';
import {formatPeriod} from './profile-content.mjs';
import {referenceBrowser} from './resume-reference-browser.mjs';
import {emptyState} from './ui-surfaces.mjs';

/** @template {keyof HTMLElementTagNameMap} K @param {HTMLElement} p @param {K} t @param {string} [text] */
const node=(p,t,text)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;p.append(n);return n;};
/** @param {MaterialRow} row */
function description({details={},evidence=[]}){
  const {start,end,institution,role,major,degree,expectedGraduation,courses,location}=details;
  const metadata=[institution,role,major,degree,location,start||end?formatPeriod(start,end):'',expectedGraduation&&'预计毕业：'+expectedGraduation].filter(Boolean).join(' · ');
  return [metadata,courses&&'相关课程：'+courses,...evidence.map(f=>f.text)].filter(Boolean).join('\n');
}

/** @param {HTMLElement} body @param {HTMLElement} footer
 * @param {MaterialProfile} profile @param {AvailableExperience[]} available
 * @param {{onChange:()=>void,openBlank:()=>void}} actions */
export function jobResumeExperiencePicker(body,footer,profile,available,{onChange,openBlank}){
  const groups=jobResumeMaterialGroups(profile,available);
  const content=node(body,'section');content.className='job-resume-experience-picker';content.hidden=true;
  const count=node(footer,'output');count.className='resume-reference-count job-resume-choice-count';count.setAttribute('aria-live','polite');count.hidden=true;
  footer.prepend(count);
  const entries=groups.flatMap(({label,type,entries})=>entries.map(row=>{
    const check=document.createElement('input');
    check.type='checkbox';check.setAttribute('aria-label','选择 '+row.title);
    return {check,id:row.id,title:row.title,type,group:label,description:type==='skills'?'技能与工具':description(row)};
  }));
  /** @type {(()=>void) | undefined} */
  let dispose;
  let rendered=false;
  function render(){
    if(rendered)return;
    rendered=true;
    if(entries.length)dispose=referenceBrowser(content,entries,{searchLabel:'搜索经历或技能',reviewSelection:true,toggleRow:true,onSelectionChange:onChange}).dispose;
    else emptyState(content,{title:'暂无可带入的经历或技能',heading:'h3',compact:true,primary:{label:'直接填写',onClick:openBlank}});
  }
  return {
    hasChoices:entries.length>0,
    dispose:()=>dispose?.(),
    /** @param {boolean} visible */
    state(visible){
      content.hidden=count.hidden=!visible;
      /** @type {Selection} */
      const payload={profileRevision:profile.revision,education:[],experiences:[],skills:[]};
      if(!visible)return {payload,valid:false};
      render();
      for(const {id,type,check} of entries)if(check.checked)payload[type].push(id);
      const total=payload.education.length+payload.experiences.length+payload.skills.length;
      const limit=groups.find(({type})=>payload[type].length>RESUME_SECTION_LIMITS[type]);
      const label=limit?.type==='experiences'?'非教育经历':limit?.label.replace('（选填）','');
      const message=limit?' · '+label+'最多 '+RESUME_SECTION_LIMITS[limit.type]+' 项':total?'':entries.length?' · 至少选择 1 项':'';
      const text='已选 '+total+' 项'+message;
      if(count.textContent!==text)count.textContent=text;
      return {payload,valid:total>0&&!limit};
    }
  };
}
