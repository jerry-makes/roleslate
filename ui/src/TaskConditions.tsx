import {Input,Choice} from './TaskFields';
import {mountView} from './mount-rows';
import {limits, notifications, defaultNotifications} from '../../app/automation-condition-limits.mjs';
import type {Conditions} from './automation-conditions';
export type {Conditions} from './automation-conditions';

type Field=HTMLInputElement|HTMLSelectElement;
type Toggle={value:string;check:HTMLInputElement};
type Fields=Partial<Record<keyof Conditions,Field|Toggle[]>>;
interface Options {
  type:string;
  legacyFollowup:boolean;
  values:Conditions;
  labels:Record<string,string>;
  account:HTMLSelectElement;
  copySearch:(control:HTMLButtonElement,days:HTMLInputElement,limit:HTMLInputElement)=>void;
  copyMail:(limit:HTMLInputElement)=>void;
}

function read(fields:Fields):Conditions {
  const values:Record<string,string[]|string|boolean|number>={};
  for(const [key,field] of Object.entries(fields)){
    if(Array.isArray(field))values[key]=field.filter(t=>t.check.checked).map(t=>t.value);
    else if(field instanceof HTMLInputElement&&field.type==='checkbox')values[key]=field.checked;
    else if(field.type==='number'){
      if(!field.disabled&&field.value!=='')values[key]=Number(field.value);
    }else if(field.value.trim()){
      values[key]=['directions','cities'].includes(key)
        ?field.value.split(/[,，、]/).map(s=>s.trim()).filter(Boolean):field.value.trim();
    }
  }
  return values;
}

// Recreate condition fields on a change of task type. The mailbox selector
// keeps its identity and selection when switching between the two mail tasks.
export function mountTaskConditions(host:HTMLElement,opts:Options){
  const {type,values:c,account,labels}=opts;
  const fields:Fields={};
  const register=(key:keyof Conditions)=>(node:Field|null)=>{if(node)fields[key]=node};
  const mailbox=type==='sync_mail'||type==='check_mail';
  let copy:HTMLButtonElement|null=null;
  const mailTypes:Toggle[]=[];
  const needsAccount=()=>type==='sync_mail'||
    (fields.syncFirst instanceof HTMLInputElement&&fields.syncFirst.checked);
  const accountVisibility=()=>{
    const needed=needsAccount();
    if(fields.mailLimit instanceof HTMLInputElement){
      fields.mailLimit.closest('label')!.hidden=!needed;
      fields.mailLimit.disabled=!needed;
    }
    account.closest('label')!.hidden=!needed;
    account.required=needed;
    if(copy){copy.hidden=!needed;copy.disabled=!needed||!account.value;}
  };
  const dispose=mountView(host,<>
    {type==='search_public_jobs'&&<>
      <Input label="岗位关键词（可选）" field={register('query')} value={c.query}
        placeholder="例如：软件测试；留空则不限岗位" maxLength={limits.queryLength}/>
      {!!c.cities?.length&&<Input label="工作城市" field={register('cities')} value={c.cities[0]} readOnly/>}
      <Input label="最近发布天数" field={register('recentDays')} type="number" min={1}
        max={Number.MAX_SAFE_INTEGER} placeholder="不限制发布时间" value={c.recentDays}/>
      <Input label="本次入库岗位上限" field={register('searchLimit')} type="number"
        min={1} max={limits.count} value={c.searchLimit??limits.defaultSearch} required/>
      <button type="button" className="secondary small" ref={node=>{
        if(node)node.onclick=()=>opts.copySearch(node,fields.recentDays as HTMLInputElement,fields.searchLimit as HTMLInputElement);
      }}>复制搜索设置</button>
    </>}
    {type==='update_jobs'&&<Input label="本次新增岗位上限" field={register('maxNewJobs')} type="number"
      min={1} max={limits.count} value={c.maxNewJobs} placeholder="沿用岗位池设置"/>}
    {type==='summarize_jobs'&&<>
      <Input label="岗位方向" field={register('directions')} value={(c.directions??[]).join('，')}
        placeholder="不限；多个方向用逗号分隔"/>
      <Input label="城市" field={register('cities')} value={(c.cities??[]).join('，')}
        placeholder="不限；多个城市用逗号分隔"/>
      <Choice label="招聘类型" field={register('recruitmentType')} selected={c.recruitmentType??''}
        rows={[['','全部'],['校园招聘','校园招聘'],['社会招聘','社会招聘'],['实习','实习']]}/>
      <Choice label="薪资说明" field={register('salaryDisclosure')} selected={c.salaryDisclosure??''}
        rows={[['','全部'],['disclosed','薪资已说明'],['undisclosed','薪资未说明']]}/>
      <Input label="首次检查最近几天新增岗位" field={register('lookbackDays')} type="number"
        min={limits.lookback.min} max={limits.lookback.max} value={c.lookbackDays??limits.lookback.fallback} required/>
    </>}
    {type==='check_mail'&&<>
      <fieldset><legend>需要检查的通知</legend>{notifications.map(value=>
        <Input key={value} label={labels[value]} type="checkbox"
          checked={(c.mailTypes??defaultNotifications).includes(value)} field={check=>{
            if(check){mailTypes.push({value,check});fields.mailTypes=mailTypes;}
          }}/>)}</fieldset>
      <Input label="检查前先同步选定邮箱" field={register('syncFirst')} type="checkbox" checked={c.syncFirst??false}/>
    </>}
    {['check_calendar','check_followups','daily_overview'].includes(type)&&
      <Input label="提前查看几天内的日程" field={register('reminderDays')} type="number"
        value={c.reminderDays??(opts.legacyFollowup?limits.reminder.fallback:limits.reminder.initial)}
        min={limits.reminder.min} max={limits.reminder.max} required/>}
    {['check_applications','check_followups','daily_overview'].includes(type)&&
      <Input label="多少天未跟进时提醒" field={register('staleDays')} type="number"
        value={c.staleDays??limits.stale.fallback} min={limits.stale.min} max={limits.stale.max} required/>}
    {mailbox&&<>
      <Input label="每次同步邮件上限" field={register('mailLimit')} type="number"
        value={c.mailLimit} min={1} max={Number.MAX_SAFE_INTEGER} placeholder="默认 200 封"/>
      <button type="button" className="secondary small" ref={node=>{
        copy=node;
        if(node)node.onclick=()=>opts.copyMail(fields.mailLimit as HTMLInputElement);
      }}>复制邮箱同步上限</button>
    </>}
  </>);
  if(mailTypes.length){
    const validate=()=>mailTypes[0].check.setCustomValidity(mailTypes.some(v=>v.check.checked)?'':'请至少选择一种通知。');
    for(const item of mailTypes)item.check.onchange=validate;
    validate();
  }
  if(fields.syncFirst instanceof HTMLInputElement)fields.syncFirst.onchange=accountVisibility;
  if(fields.mailLimit instanceof HTMLInputElement)fields.mailLimit.closest('label')!.before(account.closest('label')!);
  account.onchange=accountVisibility;
  accountVisibility();
  return {dispose,needsAccount,read:()=>read(fields)};
}
