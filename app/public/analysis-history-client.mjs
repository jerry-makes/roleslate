import {analysisText, analysisQuestion} from './analysis-display-copy.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {confirmAction,emptyState} from './ui-surfaces.mjs';
import {requestJson} from './request-json.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';

function add(parent, tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}
function timeOf(item) {
  return item.at ? new Date(item.at).toLocaleString('zh-CN', {hour12:false}) : '时间未记录';
}
function affiliation(item) {
  return [item.company, item.team].filter(value=>typeof value==='string'&&value.trim()).join(' / ');
}
function section(parent, title) {
  const block = add(parent, 'section');
  add(block, 'h3', title);
  return add(block, 'div', null, 'analysis-report-section-body');
}
const statusTone = new Map([
  ['已有事实满足要求', 'good'], ['直接证据较充分', 'good'],
  ['已有部分相关经历', 'warn'],
  ['已确认存在差距', 'gap'], ['已确认不满足要求', 'gap']
]);
export function historyDependency(result){
 if(result.pendingWorkspace)return '请先处理这个岗位尚未完成的分析或补充。';
 if(result.missingProfileSources)return '原经历版本已不可用，仍可查看这份报告。';
 if(result.removed)return '岗位已移出「我的岗位」，无法回到原分析继续补充。';
 if(result.changedMaterials)return '岗位描述或经历版本已变，当前材料无法用于继续这次分析。';
 if(!result.session&&!result.managedWorkspace&&!result.needsOriginal)return '这份记录只有摘要，缺少各项依据与对应回答，无法继续补充。';
 return '';
}
export function renderReport(article, item) {
  const report = item.result;
  // History lists open questions first, then handled ones. Only promote one when the saved next action asks for an answer.
  const context = {
    gates: report.details.filter(row => row.status === '已确认不满足要求').map(row => row.title).filter(Boolean),
    question: report.next[0] === '补充关键信息' ? analysisQuestion(report.questions[0]) : undefined
  };
  const header = add(article, 'header');
  add(header, 'h2', item.title);
  add(header, 'p', [affiliation(item),timeOf(item)].filter(Boolean).join('　'), 'analysis-report-meta');
  const decision = section(article, '当前判断');
  decision.classList.add('analysis-report-decision');
  if (report.heading) add(decision, 'p', analysisText(report.heading, context), 'analysis-report-lead');
  for (const line of [report.eligibility, report.fit].filter(line=>line && !['目前未达到核心匹配偏弱的判断条件','现有信息不足以判定匹配偏弱'].includes(line))) add(decision, 'p', analysisText(line, context));
  if (report.status && report.status !== '足以判断') {
    add(decision.previousElementSibling, 'span', analysisText(report.status), 'analysis-report-status');
  }
  if (report.risk) {
    const risk = section(article, '岗位风险');
    for (const line of [report.risk.summary, ...report.risk.findings].filter(Boolean)) add(risk, 'p', line);
  }
  if (report.details.length) {
    const requirements = section(article, '岗位要求与当前事实');
    for (const row of report.details) {
      const detail = add(requirements, 'div', null, 'analysis-report-requirement analysis-report-status-row');
      add(detail, 'h4', row.title);
      const badge = add(detail, 'span', analysisText(row.status), 'analysis-report-status');
      const tone = statusTone.get(row.status);
      if (tone) badge.classList.add(tone);
    }
    const facts = report.details.filter(row => row.reason || row.explanation);
    if (facts.length) {
      const evidence = section(article, '已有依据');
      for (const row of facts) {
        const detail = add(evidence, 'div', null, 'analysis-report-requirement');
        if (facts.length > 1) add(detail, 'h4', row.title);
        for (const text of new Set([row.reason,row.explanation].filter(Boolean))) add(detail,'p',analysisText(text));
      }
    }
  }
  for (const [label, rows] of [['待核实事项',report.questions],['下一步',report.next],['简历建议',report.suggestions]]) {
    if (!rows.length) continue;
    const list = add(section(article, label), 'ul');
    for (const line of rows) add(list, 'li', label === '待核实事项' ? analysisQuestion(line) : analysisText(line));
  }
  if (item.jdText) {
    const source = add(article, 'details');
    add(source, 'summary', '分析时的职位描述');
    add(source, 'p', item.jdText, 'analysis-report-jd');
  }
}

// The final heading may be closer to the bottom than the available viewport.
// Keep the chosen label while travelling and at the clamped destination.
function connectChapters(body, choice, headings, signal) {
  let frame = null, jumpTop = null, resize = null;
  const cancel = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    resize?.disconnect();
    frame = resize = null;
  };
  signal.addEventListener('abort', cancel, {once:true});
  const options = {passive:true, signal};
  for (const type of ['wheel','touchstart','pointerdown','keydown']) {
    body.addEventListener(type, cancel, options);
  }
  choice.addEventListener('change', () => {
    const heading = headings[choice.selectedIndex];
    if (!heading) return;
    cancel();
    const from = body.scrollTop;
    // A jump can start while the drawer is still sizing to the report.
    const destination = () => {
      const rect = body.getBoundingClientRect();
      const scale = rect.height / body.offsetHeight || 1;
      const top = body.scrollTop + (heading.getBoundingClientRect().top - rect.top) / scale - 12;
      return Math.max(0, Math.min(top, body.scrollHeight - body.clientHeight));
    };
    let to = destination();
    const start = performance.now();
    const step = now => {
      const progress = Math.min(1, Math.max(0, (now - start) / 220));
      if (progress < 1 && !reducedSurfaceMotion() && Math.abs(to - from) > 1) {
        body.scrollTop = to + (from - to) * (1 - progress) ** 3;
        frame = requestAnimationFrame(step);
      } else {
        // The final resize notification can follow this frame. Follow the
        // live end of the drawer until its own size transition has settled.
        body.scrollTop = destination();
        jumpTop = body.scrollTop;
        if (body.hasAttribute('data-surface-resizing') && !reducedSurfaceMotion()) {
          frame = requestAnimationFrame(step);
        } else {
          cancel();
        }
      }
    };
    step(start);
    if (frame !== null) {
      resize = new ResizeObserver(() => { to = destination(); });
      resize.observe(body);
      resize.observe(heading.closest('article'));
    }
    queueMicrotask(() => {
      if (!signal.aborted && heading.isConnected && headings[choice.selectedIndex] === heading) {
        heading.focus({preventScroll:true});
      }
    });
  }, {signal});
  body.addEventListener('scroll', () => {
    if (frame !== null || body.scrollTop === jumpTop) return;
    jumpTop = null;
    const top = body.getBoundingClientRect().top + 16;
    const index = Math.max(0, headings.findLastIndex(h => h.getBoundingClientRect().top <= top));
    if (choice.selectedIndex !== index) {
      choice.selectedIndex = index;
      choice.dispatchEvent(new Event('input'));
    }
  }, options);
}

function readReport(drawer, get, row, onBack, scope, canContinue, handleContinue, onRemoved) {
  const {dialog, header, body} = drawer;
  const heading = header.querySelector('h2');
  const listTitle = heading.textContent;
  const listBodyScroll = dialog.scrollTop;
  const back = add(header, 'button', '返回', 'secondary analysis-report-back');
  back.type = 'button';
  header.prepend(back);
  heading.textContent = '分析报告';
  dialog.classList.add('analysis-report-dialog');
  const article = add(body, 'article', null, 'analysis-report-content');
  const loading = add(article, 'p');
  loading.role = 'status';
  const controller = new AbortController();
  const abort = () => controller.abort();
  dialog.addEventListener('close', abort, {once:true});
  let missing = false, saving = false, deciding = false, chapterNav = null;
  function leave(refresh=false) {
    if(saving||controller.signal.aborted)return;
    abort();
    dialog.removeEventListener('close', abort);
    article.remove();
    chapterNav?.remove();
    back.remove();
    dialog.classList.remove('analysis-report-dialog');
    heading.textContent = listTitle;
    dialog.scrollTop = listBodyScroll;
    onBack(missing||refresh===true);
  }
  back.onclick = leave;
  dialog.scrollTop = 0;
  back.focus({preventScroll:true});
  let reading=false,retry=null;
  async function loadReport(){
    if(reading||controller.signal.aborted)return;
    reading=true;retry?.setAttribute('aria-disabled','true');
    showReadPlaceholder(loading,'正在读取分析报告…');
    try{
      const {item}=await get(row.id,controller.signal);
      if (controller.signal.aborted) return;
      if(retry&&document.activeElement===retry)back.focus({preventScroll:true});
      article.replaceChildren();
      renderReport(article, item);
      const sections=[...article.querySelectorAll(':scope > section')].filter(s=>s.querySelector('.analysis-report-section-body')?.textContent.trim());
      if(sections.length>1){
        chapterNav=add(dialog,'label','跳至章节','analysis-report-jump');
        body.before(chapterNav);
        const choice=add(chapterNav,'select');choice.setAttribute('aria-label','跳至章节');
        const headings=sections.map((s,index)=>{
          const h=s.querySelector('h3');
          choice.add(new Option(h.firstChild.textContent,String(index)));
          h.tabIndex=-1;
          return h;
        });
        connectChapters(dialog, choice, headings, controller.signal);
      }
      const link = add(article.firstElementChild, 'a', '继续补充', 'ui-action-link secondary');
      const params = new URLSearchParams({historyId:item.id, historyScope:scope});
      if(item.scope.startsWith('o:'))params.set('opportunity',item.scope.slice(2));
      link.href='/analysis?'+params;
      link.dataset.continueReport='';
      const remove=add(article.firstElementChild,'button','删除记录','danger');
      remove.type='button';remove.dataset.removeReport='';
      revealPanelContent(article);
      if (chapterNav) revealPanelContent(chapterNav);
      function showNotice(text,limit=false){
        let note=link.parentElement.querySelector('[data-history-dependency]');
        if(!note){note=add(link.parentElement,'p');note.dataset.historyDependency='';note.role='status';}
        note.classList.toggle('analysis-report-limit',limit);
        note.textContent=text;
      }
      remove.onclick=async()=>{
        if(deciding||saving||link.getAttribute('aria-busy')==='true')return;
        deciding=true;
        try{
          const confirmed=await confirmAction('其他分析记录、岗位和简历都会保留。',{
            title:'删除这份分析记录？',confirmLabel:'删除记录',danger:true,parent:dialog,opener:remove,signal:controller.signal
          });
          if(!confirmed||controller.signal.aborted)return;
          saving=true;remove.disabled=true;
          const result=await requestJson('/api/profile/analysis-history/remove',{method:'POST',
            headers:{'content-type':'application/json','x-profile-key':localStorage.getItem('career-profile-local-key')??''},
            body:JSON.stringify({scope,id:item.id})});
          saving=false;
          for(const id of result.removedIds??[item.id])onRemoved(id);
          leave(true);
        }catch(error){
          if(controller.signal.aborted)return;
          missing=error.body?.error==='analysis_history_not_found';
          showNotice(missing?'历史列表已更新，请返回查看。':'删除未完成，请重试。');
        }finally{
          saving=false;deciding=false;remove.disabled=false;
        }
      };
      if(!canContinue()){link.removeAttribute('href');link.setAttribute('aria-disabled','true');}
      link.onclick=async event=>{
        if(!canContinue()||deciding||saving){event.preventDefault();return;}
        event.preventDefault();
        if(link.getAttribute('aria-busy')==='true')return;
        link.setAttribute('aria-busy','true');
        let action;
        try{
          const result=await requestJson('/api/profile/analysis-history/continue',{method:'POST',signal:controller.signal,
            headers:{'content-type':'application/json','x-profile-key':localStorage.getItem('career-profile-local-key')??''},body:JSON.stringify({id:item.id,scope})});
          const reason=historyDependency(result);
          if(reason){showNotice(reason,true);return;}
          action=handleContinue?await handleContinue(item,scope,result):'navigate';
        }catch(error){if(!controller.signal.aborted)showNotice('暂时无法恢复这份报告，请重试。');return;}
        finally{link.removeAttribute('aria-busy');}
        if(!dialog.open||controller.signal.aborted)return;
        if(action==='navigate'){location.assign(link.href);return;}
        if(typeof action==='function'){leave();drawer.close();requestAnimationFrame(action);}
      };
    }catch(error){
      if (controller.signal.aborted) return;
      missing = error.body?.item === null;
      loading.textContent = missing ? '这份报告已不在当前列表。' : '暂时无法读取这次分析。';
      if(missing){retry?.remove();return;}
      if(!retry){retry=add(article,'button','重新读取','secondary small');retry.type='button';retry.onclick=loadReport;}
      retry.removeAttribute('aria-disabled');
    }finally{reading=false;}
  }
  loadReport();
  return leave;
}

export function historyRecordRow(parent,{id,title,secondary,time}) {
  const line=add(parent,'article',null,'resume-history-item');
  const button=add(line,'button',null,'secondary');
  button.type='button';button.dataset.historyId=id;
  const info=add(button,'span',null,'resume-library-info');
  add(info,'strong',title);
  if(secondary)add(info,'small',secondary);
  if(time)add(info,'small',time);
  add(button,'span','查看','analysis-history-action');
  return button;
}

export function historyButton(parent, scope, canContinue=()=>true, handleContinue=null, {reportList=scope==='tool',requireRecords=false}={}) {
  const trigger = add(parent, 'button', '分析历史', 'secondary');
  trigger.type = 'button';
  const get = (id, signal) => {
    const query = new URLSearchParams({scope});
    if (id) query.set('id', id);
    return requestJson('/api/profile/analysis-history?' + query, {signal,
      headers:{'x-profile-key':localStorage.getItem('career-profile-local-key') ?? ''}});
  };
  if(requireRecords){
    const owner=localStorage.getItem('career-profile-local-key');
    trigger.hidden=true;
    void get().then(({items})=>{
      if(trigger.isConnected&&owner===localStorage.getItem('career-profile-local-key')&&Array.isArray(items))trigger.hidden=!items.length;
    }).catch(()=>{});
  }
  trigger.onclick = () => {
    let returnToList = null;
    const drawer = createDrawer('分析历史', () => void drawer.destroy(), null, {
      centered:true, footerClose:false, restoreFocus:()=>requireRecords&&trigger.hidden?parent.querySelector('button:not([hidden]):not(:disabled)'):trigger, saveOnClose:false,
      beforeClose() {
        if (!returnToList) return true;
        returnToList();
        return false;
      }
    });
    drawer.dialog.classList.add('resume-history-dialog','analysis-history-dialog');
    if (reportList) drawer.dialog.classList.add('tool-analysis-history');
    const body = document.createElement('section');
    body.className = 'stack analysis-history';
    drawer.open(body);
    const controller = new AbortController();
    drawer.dialog.addEventListener('close', () => controller.abort(), {once:true});
    const channel=globalThis.BroadcastChannel?new BroadcastChannel('analysis-history-removed'):null;
    drawer.dialog.addEventListener('close',()=>channel?.close(),{once:true});
    let currentId=null,refreshOnBack=false,listTurn=0;
    function position(listElement,selected){
      const buttons=[...listElement.querySelectorAll('article button')];
      return {index:Math.max(0,buttons.indexOf(selected)),selectedId:selected?.dataset.historyId,
        scroll:drawer.dialog.scrollTop};
    }
    if(channel)channel.onmessage=({data:id})=>{
      if(typeof id!=='string'||!drawer.dialog.open)return;
      const listElement=body.querySelector('.resume-history-list');
      if(!listElement){void list();return;}
      if(![...listElement.querySelectorAll('article button')].some(b=>b.dataset.historyId===id))return;
      if(currentId===id)returnToList?.(true);
      else if(currentId)refreshOnBack=true;
      else void list(position(listElement,document.activeElement.closest('article button')));
    };
    let listPending=false,refreshPending=false;
    async function list(restore=null,retry=null){
      if(listPending){if(!retry)refreshPending=true;return;}
      listPending=true;
      const turn=++listTurn;
      if(!retry)body.replaceChildren();
      const slot=retry?.parentNode??add(body,'div',null,'analysis-history-read');
      const state=slot.querySelector('[role=status]')??add(slot,'p');
      state.role='status';
      if(retry)retry.setAttribute('aria-disabled','true');
      showReadPlaceholder(state,'正在读取分析历史…');
      try {
        const {items} = await get(null,controller.signal);
        if (!drawer.dialog.open||turn!==listTurn) return;
        const restoreRetryFocus=Boolean(retry&&document.activeElement===retry);
        slot.remove();
        if(requireRecords&&Array.isArray(items))trigger.hidden=!items.length;
        if (!items.length) {
          emptyState(body,{title:'还没有分析记录',icon:'resume',heading:'h3',compact:true});
          if(restore||restoreRetryFocus)drawer.header.querySelector('.drawer-close').focus({preventScroll:true});
          return;
        }
        if (!reportList) {
          drawer.header.querySelector('h2').textContent = scope==='standalone' ? '单次分析历史' : items[0].title+'的最新分析';
        }
        const listElement = add(body,'div',null,'resume-history-list');
        function appendRow(row) {
          const button = historyRecordRow(listElement,{id:row.id,title:row.title,secondary:affiliation(row),time:timeOf(row)});
          button.onclick = () => {
            listElement.querySelector('[aria-current]')?.removeAttribute('aria-current');
            button.setAttribute('aria-current','true');
            const restore=position(listElement,button);
            currentId=row.id;
            returnToList = readReport(drawer, get, row, missing => {
              returnToList = null;currentId=null;
              if (!drawer.dialog.open) return;
              if(missing||refreshOnBack){refreshOnBack=false;void list(restore);return;}
              button.focus({preventScroll:true});
              drawer.dialog.scrollTop = restore.scroll;
              revealPanelContent(body);
            }, scope, canContinue, handleContinue, id=>channel?.postMessage(id));
          };
        }
        for (const row of items.filter(row=>!row.scope.startsWith('s:'))) appendRow(row);
        const unbound = items.filter(row=>row.scope.startsWith('s:'));
        if (unbound.length) {
          add(listElement,'h3','未绑定岗位的单次分析','analysis-history-group');
          unbound.forEach(appendRow);
        }
        if(restoreRetryFocus&&!restore)listElement.querySelector('article button')?.focus({preventScroll:true});
        if(restore){
          const buttons=[...listElement.querySelectorAll('article button')];
          const target=buttons.find(b=>b.dataset.historyId===restore.selectedId)??buttons[Math.min(restore.index,buttons.length-1)];
          target?.focus({preventScroll:true});
          drawer.dialog.scrollTop=restore.scroll;
        }
      } catch {
        if (!drawer.dialog.open||turn!==listTurn) return;
        state.textContent = '分析历史暂时无法读取。';
        const next=retry??add(slot,'button','重新读取','secondary small');
        next.removeAttribute('aria-disabled');next.onclick=()=>{if(!listPending)void list(restore,next);};
        if(restore&&!retry)next.focus({preventScroll:true});
      }finally{
        listPending=false;
        if(refreshPending&&drawer.dialog.open){refreshPending=false;void list(restore);}
      }
    }
    void list();
  };
  return trigger;
}
