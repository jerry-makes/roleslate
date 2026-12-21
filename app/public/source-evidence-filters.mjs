import {completeGeographyOptions,GEOGRAPHY_REGIONS} from '/geography-catalog.mjs';
import {autoSaveSetting} from './gear-preferences.mjs';
import {showResultToast,dropdownChevron,bindHoverHelp} from './ui-surfaces.mjs';

// Only enabled criteria enter a search. Persist each choice even while its group is disabled.
export function installSourceFilters(searchForm,{add,searchPrefs,validRecentDays}){
  let loaded=false;
  const filterBlock=add(searchForm,'div','');filterBlock.className='source-evidence-filters';
  const filterTop=add(filterBlock,'div','');filterTop.className='source-filter-top';
  const disclosure=add(filterTop,'button','筛选条件');
  disclosure.type='button';disclosure.id='source-ai-filter-toggle';
  disclosure.append(dropdownChevron());disclosure.setAttribute('aria-controls','source-ai-filter-body');
  const enabled=add(filterTop,'input','');
  enabled.type='checkbox';enabled.id='source-ai-filters-enabled';enabled.setAttribute('role','switch');
  enabled.setAttribute('aria-label','启用筛选条件');
  const summary=add(filterTop,'span','');summary.className='source-filter-summary';
  const filterBody=add(filterBlock,'div','');filterBody.id='source-ai-filter-body';
  function expandFilters(open){
   filterBody.hidden=!open;
   disclosure.setAttribute('aria-expanded',String(open));
  }
  disclosure.onclick=()=>expandFilters(filterBody.hidden);
  expandFilters(false);
  const modes=add(filterBody,'div','');modes.className='source-match-modes';modes.role='radiogroup';modes.setAttribute('aria-label','匹配方式');
  function modeOption(parent,value,text){
   const label=add(parent,'label',''),field=add(label,'input','');
   field.type='radio';field.name='matchMode';field.value=value;field.checked=value==='all';
   add(label,'span',text);return field;
  }
  const strict=add(modes,'div','');
  const matchAll=modeOption(strict,'all','符合所有条件');
  const filterHelp=add(strict,'button','!');
  filterHelp.type='button';filterHelp.className='source-filter-warning';
  filterHelp.setAttribute('aria-label','严格筛选说明');
  bindHoverHelp(filterHelp,'仅保留每项条件都有明确依据的来源，结果可能较少。',{id:'source-match-help'});
  const matchAny=modeOption(modes,'any','符合其中之一');
  const evidenceFields=add(filterBody,'div','');evidenceFields.className='source-filter-fields';
  function condition(id,text,fields){
   const group=add(evidenceFields,'div',''),label=add(group,'label',''),toggle=add(label,'input','');
   toggle.type='checkbox';toggle.id='source-ai-'+id+'-enabled';toggle.setAttribute('aria-controls',fields.map(s=>'source-ai-'+s).join(' '));
   add(label,'span',text);return [group,toggle];
  }
  const [recentGroup,recentEnabled]=condition('recent','近几天发布',['recent-days']);
  const [deadlineGroup,deadlineEnabled]=condition('deadline','几天内截止',['deadline-days']);
  const [regionGroup,regionEnabled]=condition('region','地区',['province','city']);
  function daysInput(parent,id,name){
   const field=add(parent,'input','');field.id='source-ai-'+id;field.inputMode='numeric';field.placeholder='留空不限';field.setAttribute('aria-label',name);return field;
  }
  const recentDays=daysInput(recentGroup,'recent-days','最近发布天数');
  const deadline=daysInput(deadlineGroup,'deadline-days','几天内截止');
  const area=add(regionGroup,'div','');area.className='source-filter-area';
  function geoField(name,id){
   const field=add(area,'select','');field.id='source-ai-'+id;field.setAttribute('aria-label',name);
   field.dataset.menuMinWidth='156';return field;
  }
  const province=geoField('省份','province'),city=geoField('城市','city');
  city.dataset.requiresSelection=province.id;
  function fillGeo(select,values,value=''){
   select.replaceChildren(new Option(select===province?'全部省份':'全部城市',''),...values.map(v=>new Option(v,v)));
   if(values.includes(value))select.value=value;
  }
  function fillCities(value){fillGeo(city,province.value?completeGeographyOptions(province.value).cities:[],value);}
  fillGeo(province,completeGeographyOptions().provinces);fillCities();
  function filterValues(){
   const region=enabled.checked&&regionEnabled.checked;
   return {mode:matchAny.checked?'any':'all',deadlineDays:enabled.checked&&deadlineEnabled.checked?Number(deadline.value.trim()||0):0,
    province:region?province.value:'',city:region&&province.value?city.value:''};
  }
  function paintFilters(){
   const active=enabled.checked;
   for(const control of [matchAny,matchAll,recentEnabled,deadlineEnabled,regionEnabled])control.disabled=!active;
   recentDays.disabled=!active||!recentEnabled.checked;
   deadline.disabled=!active||!deadlineEnabled.checked;
   province.disabled=city.disabled=!active||!regionEnabled.checked;
   recentDays.setCustomValidity('');deadline.setCustomValidity('');
   const chosen=[!recentDays.disabled&&validRecentDays(recentDays.value.trim()),!deadline.disabled&&validRecentDays(deadline.value.trim()),!province.disabled&&province.value].filter(Boolean).length;
   summary.textContent=active?(chosen?'已启用 '+chosen+' 项':'未限定条件'):'已关闭';
  }

  function filterSettings(){
   const days=recentDays.value.trim(),due=deadline.value.trim();
   if(days&&!validRecentDays(days)||due&&!validRecentDays(due))return;
   return JSON.stringify({searchFiltersEnabled:enabled.checked,searchDaysEnabled:recentEnabled.checked,searchDays:days,
    searchDeadlineEnabled:deadlineEnabled.checked,searchRegionEnabled:regionEnabled.checked,
    searchFilters:{mode:matchAny.checked?'any':'all',deadlineDays:Number(due||0),province:province.value,city:city.value}});
  }
  const filtersSave=autoSaveSetting(filterSettings,
   value=>searchPrefs.save(JSON.parse(value)),()=>showResultToast('筛选条件未保存，请重试。',{error:true}));

  function updateFilters(){
   if(!loaded)return;
   for(const [field,option] of [[recentDays,recentEnabled],[deadline,deadlineEnabled]]){
    if(!enabled.checked||!option.checked){
     if(field.value.trim()&&!validRecentDays(field.value.trim()))field.value=field.defaultValue;
    }else if(!field.value.trim()||validRecentDays(field.value.trim()))field.defaultValue=field.value;
   }
   paintFilters();void filtersSave.commit().catch(()=>{});
  }
  enabled.onchange=()=>{
   if(enabled.checked)expandFilters(true);
   updateFilters();
  };
  province.onchange=()=>{fillCities(city.value);updateFilters();};
  for(const field of [matchAll,matchAny,city,recentEnabled,deadlineEnabled,regionEnabled,recentDays,deadline])field.onchange=updateFilters;
  for(const field of [recentDays,deadline])field.oninput=()=>paintFilters();
  function restore(prefs){
    recentDays.value=prefs.searchDays??'';
    recentEnabled.checked=prefs.searchDaysEnabled===true;
    const saved=prefs.searchFilters??{};
    matchAny.checked=saved.mode==='any';matchAll.checked=!matchAny.checked;
    deadline.value=saved.deadlineDays||'';
    recentDays.defaultValue=recentDays.value;deadline.defaultValue=deadline.value;
    const regions=saved.city&&!saved.province?GEOGRAPHY_REGIONS.filter(r=>r.cities.includes(saved.city)):[];
    province.value=saved.province||(regions.length===1?regions[0].province:'');
    fillCities(saved.city);
    deadlineEnabled.checked=prefs.searchDeadlineEnabled??!!saved.deadlineDays;
    regionEnabled.checked=prefs.searchRegionEnabled??!!province.value;
    enabled.checked=prefs.searchFiltersEnabled??(recentEnabled.checked||deadlineEnabled.checked||regionEnabled.checked);
    paintFilters();expandFilters(enabled.checked);filtersSave.reset(filterSettings());
    loaded=true;
  }
  return {restore,commit:()=>filtersSave.commit(),expand:expandFilters,values:filterValues,recentDays,deadline};
}
