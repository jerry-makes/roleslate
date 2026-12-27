import {mountView} from './mount-rows';
import {Choice,Input,type OptionPair} from './TaskFields';
import {mountTaskConditions,type Conditions} from './TaskConditions';
import {taskNames,nextSchedule,systemTimeZone,type Schedule,type Trigger} from '../../app/public/automation-schedule.mjs';

type Task=Schedule & {
  id:string;
  title:string;
  type:string;
  aiModelId?:string;
  enabled?:boolean;
  conditions?:Conditions;
};
interface Options {
  task?:Task|null;
  labels:Record<string,string>;
  account:HTMLSelectElement;
  zones:string[];
  zoneLabel:(value:string)=>string;
  copySearch:(control:HTMLButtonElement,days:HTMLInputElement,limit:HTMLInputElement)=>void;
  copyMail:(limit:HTMLInputElement)=>void;
}

const times:Record<Trigger,string>={startup:'启动应用时',daily:'每天',weekly:'每周'};
const week=[1,2,3,4,5,6,0];

// The drawer reads and submits native fields. Keep their identities when
// toggling a trigger, changing a time, or loading the model directory.
export function mountTaskEditor(host:HTMLElement,opts:Options){
  const {task,zoneLabel,account,copyMail,copySearch,labels}=opts;
  const zoneKeys=new Set([...opts.zones,...(Intl.supportedValuesOf?.('timeZone')??[]),task?.timeZone??systemTimeZone()]);
  const zones:OptionPair[]=[['__system__','系统时区（'+zoneLabel(systemTimeZone())+'）']];
  for(const key of zoneKeys)zones.push([key,zoneLabel(key)]);
  const chosen=task&&task.timeZoneMode!=='system'?task.timeZone:'__system__';
  const modelRows:OptionPair[]=[['','本地汇总（不调用 AI）']];
  if(task?.aiModelId)modelRows.push([task.aiModelId,'AI 汇总：正在读取模型']);
  const firstTriggers:readonly string[]=task?.triggers??[task?.frequency??'daily'];
  const dayId='automation-weekdays-'+(task?.id??'new');
  const triggers:{value:Trigger;check:HTMLInputElement}[]=[];
  const weekdays:{day:number;check:HTMLInputElement}[]=[];
  let form!:HTMLFormElement,title!:HTMLInputElement,type!:HTMLSelectElement,aiModel!:HTMLSelectElement;
  let range!:HTMLElement,config!:HTMLDivElement,when!:HTMLInputElement,weeklyWhen!:HTMLInputElement;
  let zone!:HTMLSelectElement,reveal!:HTMLDivElement,days!:HTMLFieldSetElement,enabled!:HTMLInputElement,preview!:HTMLParagraphElement;
  mountView(host,<form className="workbench-form automation-editor" ref={n=>{if(n)form=n;}}>
    <section className="automation-editor-section">
      <h3>任务设置</h3>
      <Input label="任务名称" field={n=>{if(n)title=n;}} value={task?.title??''} required/>
      <Choice label="执行内容" field={n=>{if(n)type=n;}} rows={Object.entries(taskNames)}
        selected={task?.type??'check_followups'}/>
      <Choice label="汇总方式" field={n=>{if(n)aiModel=n;}} model rows={modelRows} selected={task?.aiModelId??''}/>
    </section>
    <section className="automation-editor-section" ref={n=>{if(n)range=n;}}>
      <h3>检查范围</h3>
      <div className="automation-condition-fields" ref={n=>{if(n)config=n;}}/>
    </section>
    <section className="automation-editor-section automation-schedule">
      <h3>执行计划</h3>
      <div className="automation-trigger-choices">
        {(Object.keys(times) as Trigger[]).map(value=><Input key={value} label={times[value]} type="checkbox"
          field={check=>{if(check)triggers.push({value,check});}} checked={firstTriggers.includes(value)}
          controls={value==='weekly'?dayId:undefined}/>)}
      </div>
      <div className="automation-timing-fields">
        <Choice label="时区" field={n=>{if(n)zone=n;}} rows={zones} selected={chosen} search/>
        <Input label="每天时间" type="time" name="每天执行时间" field={n=>{if(n)when=n;}}
          value={task?.dailyTime??task?.time??'21:00'}/>
        <Input label="每周时间" type="time" name="每周执行时间" className="automation-weekly-time"
          field={n=>{if(n)weeklyWhen=n;}} value={task?.weeklyTime??task?.time??'21:00'}/>
      </div>
      <div className="automation-weekly-reveal" ref={n=>{if(n)reveal=n;}}>
        <div className="automation-reveal-clip">
          <fieldset className="automation-weekdays" id={dayId} ref={n=>{if(n)days=n;}}>
            <legend>执行日</legend>
            {week.map(day=><Input key={day} label={'周'+'日一二三四五六'[day]} type="checkbox"
              field={check=>{if(check)weekdays.push({day,check});}} checked={(task?.weekdays??[1]).includes(day)}/>)}
          </fieldset>
        </div>
      </div>
    </section>
    <div className="automation-editor-footer">
      <Input label="启用任务" type="checkbox" field={n=>{if(n)enabled=n;}} checked={task?.enabled??true}/>
      <p className="automation-preview" role="status" ref={n=>{if(n)preview=n;}}/>
    </div>
    <button type="submit">{task?'保存任务':'创建任务'}</button>
  </form>);

  const schedule=()=>{
    const selected=triggers.filter(t=>t.check.checked).map(t=>t.value);
    const system=zone.value==='__system__';
    const timeZoneMode:'system'|'fixed'=system?'system':'fixed';
    return {
      time:when.value,dailyTime:when.value,weeklyTime:weeklyWhen.value,
      timeZone:system?systemTimeZone():zone.value,timeZoneMode,triggers:selected,
      ...(selected.includes('weekly')?{weekdays:weekdays.filter(d=>d.check.checked).map(d=>d.day)}:{})
    };
  };

  function previewTime(){
    const s=schedule(),weekly=s.triggers.includes('weekly');
    when.closest('label')!.hidden=!s.triggers.includes('daily');
    for(const region of [weeklyWhen.closest('label')!,reveal]){
      region.dataset.open=String(weekly);
      region.inert=!weekly;
      region.setAttribute('aria-hidden',String(!weekly));
    }
    weeklyWhen.disabled=!weekly;
    days.disabled=!weekly;
    triggers[2].check.setAttribute('aria-expanded',String(weekly));
    zone.closest('label')!.hidden=!s.triggers.some(t=>t!=='startup');
    when.required=s.triggers.includes('daily');
    weeklyWhen.required=weekly;
    triggers[0].check.setCustomValidity(s.triggers.length?'':'请至少选择一个自动触发条件。');
    weekdays[0].check.setCustomValidity(weekly&&!s.weekdays?.length?'请至少选择一个每周执行日。':'');
    try{
      const next=nextSchedule(Date.now(),s);
      preview.textContent=next?'下次定时：'+new Date(next).toLocaleString('zh-CN',{timeZone:s.timeZone}):'下次启动应用时运行';
    }catch{
      preview.textContent='请检查触发条件、时间和每周执行日。';
    }
  }

  const drafts=new Map<string,Conditions>(task?[[task.type,task.conditions??{}]]:[]);
  let conditions:ReturnType<typeof mountTaskConditions>,activeType:string|undefined;
  const paintAI=()=>{aiModel.closest('label')!.hidden=type.value!=='summarize_jobs';};
  function switchTask(){
    if(activeType)drafts.set(activeType,conditions.read());
    activeType=type.value;
    form.dataset.taskType=type.value;
    conditions?.dispose();
    config.replaceChildren();
    conditions=mountTaskConditions(config,{
      type:type.value,values:drafts.get(type.value)??{},labels,account,copyMail,copySearch,
      legacyFollowup:task?.type===type.value&&type.value==='check_followups'&&!task.conditions
    });
    range.hidden=!config.childElementCount;
    paintAI();
    previewTime();
  }
  type.onchange=switchTask;
  for(const {check} of [...triggers,...weekdays])check.onchange=previewTime;
  when.onchange=weeklyWhen.onchange=zone.onchange=previewTime;
  switchTask();
  return {form,title,type,aiModel,enabled,paintAI,schedule,
    readConditions:()=>conditions.read(),requiresAccount:()=>conditions.needsAccount()};
}
