// @ts-check
import {mountSourceFilters} from './appearance-page.mjs';
/** @typedef {import('../../ui/src/gear-contract').SearchEvidence} SearchEvidence */
import {completeGeographyOptions,GEOGRAPHY_REGIONS} from '../geography-catalog.mjs';
import {autoSaveSetting} from './gear-preferences.mjs';
import {showResultToast,dropdownChevron,bindHoverHelp} from './ui-surfaces.mjs';

// Only enabled criteria enter a search. Persist each choice even while its group is disabled.
/** @param {HTMLFormElement} searchForm
 * @param {{searchPrefs:{save(patch:SearchEvidence):Promise<unknown>},validRecentDays:(value:string)=>boolean}} options
 */
export function installSourceFilters(searchForm,{searchPrefs,validRecentDays}){
  let loaded=false;
  const {disclosure,enabled,summary,filterBody,filterHelp,matchAll,matchAny,recentEnabled,deadlineEnabled,
    regionEnabled,recentDays,deadline,province,city}=mountSourceFilters(searchForm);
  disclosure.append(dropdownChevron());
  /** @param {boolean} open */
  function expandFilters(open){
   filterBody.hidden=!open;
   disclosure.setAttribute('aria-expanded',String(open));
  }
  disclosure.onclick=()=>expandFilters(filterBody.hidden);
  expandFilters(false);
  bindHoverHelp(filterHelp,'仅保留每项条件都有明确依据的来源，结果可能较少。',{id:'source-match-help'});
  /** @param {HTMLSelectElement} select @param {string[]} values */
  function fillGeo(select,values,value=''){
   select.replaceChildren(new Option(select===province?'全部省份':'全部城市',''),...values.map(v=>new Option(v,v)));
   if(values.includes(value))select.value=value;
  }
  /** @param {string} [value] */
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
  /** @param {SearchEvidence} prefs */
  function restore(prefs){
    recentDays.value=prefs.searchDays??'';
    recentEnabled.checked=prefs.searchDaysEnabled===true;
    const saved=prefs.searchFilters??{};
    matchAny.checked=saved.mode==='any';matchAll.checked=!matchAny.checked;
    deadline.value=String(saved.deadlineDays||'');
    recentDays.defaultValue=recentDays.value;deadline.defaultValue=deadline.value;
    const cityName=saved.city;
    const regions=cityName&&!saved.province?GEOGRAPHY_REGIONS.filter(r=>r.cities.includes(cityName)):[];
    province.value=saved.province||(regions.length===1?regions[0].province:'');
    fillCities(cityName);
    deadlineEnabled.checked=prefs.searchDeadlineEnabled??!!saved.deadlineDays;
    regionEnabled.checked=prefs.searchRegionEnabled??!!province.value;
    enabled.checked=prefs.searchFiltersEnabled??(recentEnabled.checked||deadlineEnabled.checked||regionEnabled.checked);
    paintFilters();expandFilters(enabled.checked);filtersSave.reset(filterSettings());
    loaded=true;
  }
  return {restore,commit:()=>filtersSave.commit(),expand:expandFilters,values:filterValues,recentDays,deadline};
}
