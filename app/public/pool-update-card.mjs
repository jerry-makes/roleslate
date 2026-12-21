import {comparePoolAnnouncements,comparePoolMetrics,validatePoolUpdateHistory} from './pool-update-statistics.mjs';
import {createPoolSyncPanel} from './pool-sync-panel.mjs';
import {setNotificationView} from './notification-center.mjs';
import {anchoredPopover,dropdownChevron} from './ui-surfaces.mjs';

export function installPoolUpdateCard({root,progressRow,settingsPanel,onRetryFailed,onSettingsOpen,onRestart}){
 const create=(tag,content,parent,cls)=>{const node=document.createElement(tag);if(content)node.textContent=content;if(cls)node.className=cls;parent?.append(node);return node;};
 const card=create('section','',null,'pool-update-card'),heading=create('header','',card),copy=create('div','',heading);
 const title=create('h2','岗位池更新',copy);title.id='pool-update-card-title';card.setAttribute('aria-labelledby',title.id);
 const subtitle=create('div','',copy,'pool-update-subtitle'),scope=create('span','',subtitle,'pool-update-scope');
 const actions=create('div','',heading,'pool-update-actions');
 const metrics=root.querySelector('.pool-gallery-risks');metrics.classList.add('pool-update-metrics');card.append(metrics);
 const buttons=[...metrics.querySelectorAll('[data-pool-metric]')],format=new Intl.NumberFormat('zh-CN');
 const deltas=new Map();
 for(const button of buttons){
  button.classList.add('pool-update-metric');
  deltas.set(button.dataset.poolMetric,create('small','',button,'pool-update-delta'));
 }
 const panel=createPoolSyncPanel({progressRow,feedback:document.getElementById('discovery-feedback'),
  stop:document.getElementById('discovery-stop'),onRestart,onRetry:(scope,id)=>scope==='failed'?onRetryFailed(id):document.getElementById('discovery-refresh').click()});
 const details=create('button','更新详情',actions,'secondary small');details.id='pool-update-details';details.type='button';details.disabled=true;details.onclick=()=>panel.open(true);
 const fetchActions=create('div','',actions,'pool-fetch-actions');
 const fetchButton=document.getElementById('discovery-refresh');fetchActions.append(fetchButton);
 const settings=create('button','',fetchActions,'secondary small pool-collection-settings');settings.type='button';settings.disabled=true;
 settings.setAttribute('aria-label','采集设置');settings.setAttribute('aria-haspopup','dialog');settings.title='采集设置';
 settings.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3h4l.5 2.6 2 .9 2.2-1.5 2.8 2.8-1.5 2.2.9 2 2.6.5v4l-2.6.5-.9 2 1.5 2.2-2.8 2.8-2.2-1.5-2 .9-.5 2.6h-4l-.5-2.6-2-.9-2.2 1.5-2.8-2.8 1.5-2.2-.9-2L1 16.5v-4l2.6-.5.9-2L3 7.8 5.8 5l2.2 1.5 2-.9z" transform="translate(1 -1) scale(.92)"/><circle cx="12" cy="12" r="3"/></svg>';
 document.body.append(settingsPanel);
 const fetchLabel=fetchButton.querySelector('span'),idleFetchLabel=fetchLabel.textContent;
 fetchButton.setAttribute('aria-controls',panel.element.id);
  fetchButton.classList.remove('secondary');
  const group=create('div','',fetchActions,'pool-update-more');
  const moreTrigger=create('button','更多',group,'secondary small');moreTrigger.type='button';moreTrigger.append(dropdownChevron());
  const choices=create('div','',group,'pool-update-more-choices');choices.id='pool-update-more-choices';choices.append(details,settings);
  settings.textContent=settings.getAttribute('aria-label');settings.removeAttribute('title');
  const settingsAnchor=create('span','',group,'pool-update-settings-position');settingsAnchor.setAttribute('aria-hidden','true');
  const morePopup=anchoredPopover(moreTrigger,choices,{width:168,above:false,menu:true});
  // Give the browser the actual invoker: otherwise light dismiss closes on pointerup
  // before a JS click toggle, which immediately opens the menu again.
  moreTrigger.setAttribute('popovertarget',choices.id);
  choices.addEventListener('beforetoggle',event=>moreTrigger.setAttribute('aria-expanded',String(event.newState==='open')));
  moreTrigger.onclick=event=>{
   event.preventDefault();
   if(choices.matches(':popover-open')){morePopup.hide();return;}
   choices.showPopover({source:moreTrigger});morePopup.position();
   choices.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  };
  details.onclick=()=>{morePopup.hide();moreTrigger.focus({preventScroll:true});panel.open(true);};
 const settingsPopup=anchoredPopover(settingsAnchor,settingsPanel,{width:300,above:false});
 const closeSettings=()=>{const restore=settingsPanel.contains(document.activeElement);settingsPopup.hide();if(restore)moreTrigger.focus({preventScroll:true});};
 const openSettings=()=>{if(settings.disabled)return;morePopup.hide();moreTrigger.focus({preventScroll:true});onSettingsOpen();settingsPopup.show();settingsPanel.querySelector('input:not(:disabled),select:not(:disabled),button:not(:disabled)')?.focus({preventScroll:true});};
 settings.onclick=()=>settingsPanel.matches(':popover-open')?closeSettings():openSettings();
 settings.setAttribute('aria-controls',settingsPanel.id);settingsPanel.addEventListener('keydown',event=>{if(event.key==='Escape'&&settingsPanel.matches(':popover-open')){event.preventDefault();event.stopPropagation();closeSettings();}});
 root.querySelector('.pool-table-controls').prepend(card);
 let counts=null,announcementCount=null,history=null,runHistory=null,filtered=false,running=false,settling=false,hasCommits=false,unavailable=false,metric='all';
 const baselineLabel=date=>'对比时间：'+new Date(date).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'});
 function paint(){
  setNotificationView(card,Number.isSafeInteger(counts?.all)&&!filtered&&metric==='all'?'pool:all':null);
  const live=(running||settling)&&hasCommits;
  const change=unavailable?{baseline:null,deltas:{}}:comparePoolMetrics({metrics:counts,history:live?runHistory:history,running:live,filtered});
  const announcements=unavailable?null:comparePoolAnnouncements({count:announcementCount,history:live?runHistory:history,running:live});
  scope.textContent=metric==='deadline'?'只计明确截止日期':filtered&&metric!=='announcements'?'当前筛选':'';
  scope.hidden=!scope.textContent;
  for(const button of buttons){
   const key=button.dataset.poolMetric,isNotice=key==='announcements',node=deltas.get(key);
   const value=isNotice?announcementCount:counts?.[key],delta=isNotice?announcements?.delta:change.deltas[key];
   button.setAttribute('aria-pressed',String(metric===key));
   button.querySelector('strong').textContent=Number.isSafeInteger(value)?format.format(value):'−';
   node.classList.remove('up','down','flat');
   if(!Number.isSafeInteger(delta)){
    node.textContent='–';node.title=!isNotice&&filtered?'没有相同筛选条件的记录':'还没有可对照的数据';
   }else{
    node.textContent=delta>0?'↑ +'+format.format(delta):delta<0?'↓ '+format.format(delta):'–';
    node.classList.add(delta>0?'up':delta<0?'down':'flat');
    node.title=baselineLabel(isNotice?announcements.baseline:change.baseline);
   }
   node.setAttribute('aria-label',Number.isSafeInteger(delta)?node.title+'，变化 '+format.format(delta):node.title);
  }
 }
 paint();
 return {element:card,panel,openSettings,closeSettings,
  setCollectionDisabled(disabled){
   settings.disabled=disabled;panel.setRetryDisabled(disabled);if(disabled)closeSettings();
   if(disabled)fetchButton.setAttribute('aria-busy','true');else fetchButton.removeAttribute('aria-busy');
   const label=disabled?'获取中…':idleFetchLabel;
   if(fetchLabel.textContent!==label)fetchLabel.textContent=label;
  },
  selectMetric(value){metric=value;paint();},
  setCounts(value,{isFiltered=false,selectedMetric='all'}={}){counts=value;filtered=isFiltered;metric=selectedMetric;paint();},
  setAnnouncementCount(value){announcementCount=value;paint();},
  setHistory(value,{settled=false}={}){
   try{history=value?validatePoolUpdateHistory(value):null;}catch{history=null;}
   if(settled){running=false;settling=false;hasCommits=false;runHistory=null;unavailable=false;}
   paint();
  },
  invalidateComparison(){running=false;settling=false;runHistory=null;unavailable=true;paint();},
  setProgress(value,options){
   const nextRunning=['starting','running','stopping'].includes(value.status);
   if(nextRunning&&!running){runHistory=history;settling=false;hasCommits=false;unavailable=false;}
   if(nextRunning&&(value.committedBatches>0||value.added>0||value.updated>0))hasCommits=true;
   if(running&&!nextRunning)settling=value.status!=='cached';
   running=nextRunning;card.dataset.updateState=value.status;panel.setProgress(value,options);details.disabled=false;paint();
  }
 };
}
