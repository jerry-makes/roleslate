import {topics, currentTopic, hasSeen, markSeen, firstModuleEntry, atModuleLanding, observeModuleNavigation, finishEntryCheck, tourArrival, beginTourVisit, finishTourVisit, goToTourStep} from './product-tour-topics.mjs';
import {attachTourExample, showResumeExample} from './product-tour-examples.mjs';
import {emptyJobPoolIntro, emptyResumeIntro, emptyResumeLessons, resumeLibraryTours} from './product-tour-sections.mjs';
import {featureRegion} from './tour-feature-region.mjs';
import {productTourCopy} from './product-tour-copy.mjs';
import {showResultToast} from './ui-surfaces.mjs';

let current;
let assets;
let visitShown=false;

function loadDriver() {
  if (!assets) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/vendor/driver.css';
    let timer;
    const deadline = new Promise((_, reject) => { timer = setTimeout(reject, 5000); });
    const styled = new Promise((resolve, reject) => {
      css.onload = resolve;
      css.onerror = reject;
    });
    document.head.append(css);
    assets = Promise.race([Promise.all([import('/vendor/driver.mjs'), styled]), deadline])
      .then(([module]) => module.driver).finally(() => clearTimeout(timer))
      .catch(error => { css.remove(); assets = null; throw error; });
  }
  return assets;
}

function visible(selector, allowDisabled = false) {
  return Array.from(document.querySelectorAll(selector)).find(node =>
    node.getClientRects().length && node.checkVisibility() && (allowDisabled || !node.matches(':disabled')) && !node.closest('[aria-disabled=true],[hidden],[inert],dialog:not([open])'));
}

function createResumeTour(normalSteps, restoreZoom) {
  const main = document.querySelector('main');
  const empty = main.dataset.tourInventory === 'resume' && main.dataset.tourCount === '0' &&
    Boolean(document.getElementById('resume-empty')) && !main.querySelector('[data-load-error="true"],[aria-busy="true"]');
  const steps = empty ? [emptyResumeIntro, ...emptyResumeLessons] : normalSteps;
  const example = {role:'产品运营', reference:false, saved:false};
  const columns = document.querySelector('.resume-editor-columns');
  const tabs = document.querySelector('.resume-fixed-tabs');
  const initialPane = columns?.dataset.pane;
  const folds = new Set();
  const positions = new Map();
  const remember = node => {
    for (; node; node = node.parentElement) {
      if (!positions.has(node) && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth))
        positions.set(node, [node.scrollLeft, node.scrollTop]);
    }
  };
  for (const node of document.querySelectorAll('#resume-controls,#resume-preview-scroll,#resume-empty,#page-tour')) remember(node);

  function showPane(pane) {
    if (!pane || !tabs?.checkVisibility() || columns.dataset.pane === pane) return;
    const button = tabs.querySelector('button[aria-pressed="false"]');
    if (button) button.click();
  }
  function prepare(step) {
    showPane(step.pane);
    const target = document.querySelector(step.target);
    if (!target) return;
    remember(target);
    const box = target.closest('details.resume-module');
    if (box && !box.open && !target.closest('summary')) {
      box.open = true;
      folds.add(box);
    }
    if (target.checkVisibility()) target.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
  }
  function restore() {
    if (!restoreZoom()) return;
    for (const box of folds) if (box.isConnected) box.open = false;
    showPane(initialPane);
    for (const [node, [left,top]] of positions)
      if (node.isConnected) node.scrollTo({left,top,behavior:'instant'});
  }
  return {steps, prepare, restore, example, empty};
}

function stepClickCue(step, signal) {
  let nextButton, marked, used = false;
  const mark = node => {
    if (marked === node) return;
    marked?.removeAttribute('data-tour-click-cue');
    marked = node;
    marked?.setAttribute('data-tour-click-cue', '');
  };
  const update = () => {
    if (signal.aborted || !nextButton) return;
    const action = step.clickCue && !used && visible(step.target);
    const canAct = action && action.matches('button,summary,[role=button],[role=tab]') &&
      !action.matches('[aria-selected=true],[aria-pressed=true],details[open] > summary') &&
      !(step.openNext && visible(step.openNext));
    mark(canAct ? action : nextButton);
  };
  if (step.clickCue) {
    const region = visible(step.target)?.closest('main') ?? document.body;
    const observer = new MutationObserver(update);
    observer.observe(region, {subtree:true, childList:true, attributes:true,
      attributeFilter:['class','style','disabled','aria-disabled','aria-pressed','aria-selected','hidden','inert','open','aria-expanded']});
    document.addEventListener('click', event => {
      if (!marked || marked === nextButton || !event.composedPath().includes(marked)) return;
      used = true;
      observer.disconnect();
      queueMicrotask(update);
    }, {capture:true, signal});
    window.addEventListener('resize', update, {signal});
    signal.addEventListener('abort', () => observer.disconnect(), {once:true});
  }
  signal.addEventListener('abort', () => mark(null), {once:true});
  return button => { nextButton = button; update(); };
}

function waitForTarget(selector, signal, timeout = 1600, allowDisabled = false) {
  if (signal.aborted) return Promise.resolve(false);
  if (visible(selector, allowDisabled)) return Promise.resolve(true);
  return new Promise(resolve => {
    const finish = found => {
      clearTimeout(timer);
      observer.disconnect();
      signal.removeEventListener('abort', cancel);
      resolve(found);
    };
    const cancel = () => finish(false);
    const observer = new MutationObserver(() => { if (visible(selector, allowDisabled)) finish(true); });
    const timer = setTimeout(cancel, timeout);
    signal.addEventListener('abort', cancel, {once:true});
    observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['hidden','disabled','aria-disabled','open','inert','data-page-read','class','style','aria-busy']});
  });
}

function restoreFocus(opener) {
  const target = opener?.isConnected && opener.checkVisibility() ? opener :
    visible('main h1, .overview-intro h2, main h2, main, #main-scroll');
  if (!target) return;
  if (!target.matches('button,a[href],select,input,textarea,[tabindex]')) target.tabIndex = -1;
  target.focus({preventScroll:true});
}

import {enterFloatingSurface,removeFloatingSurface,reducedSurfaceMotion} from './surface-motion.mjs';

function endTour(restore = true, continuingResume = null) {
  if (restore) document.body.removeAttribute('data-tour-keyboard');
  const old = current;
  current = null;
  if (!old) return;
  if(old.driver && document.querySelector('.workbench-tour')?.checkVisibility() && document.querySelector('.driver-active-element'))markSeen(old.topic);
  const card = restore && !reducedSurfaceMotion() ? old.card : null;
  const rect = card?.isConnected ? card.getBoundingClientRect() : null;
  old.controller.abort();
  old.driver?.destroy();
  if (rect?.width && !card.isConnected) {
    // Driver has already released its focus trap and spotlight. Fade only the
    // original card at its last position, outside the accessible/interactive tree.
    card.inert = true;
    card.setAttribute('aria-hidden','true');
    card.removeAttribute('id');
    for(const child of card.querySelectorAll('[id]'))child.removeAttribute('id');
    Object.assign(card.style,{position:'fixed',inset:'auto',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',pointerEvents:'none'});
    document.body.append(card);
    removeFloatingSurface(card);
  }
  if (old.resume && old.resume !== continuingResume) old.resume.restore();
  if (restore) { document.dispatchEvent(new Event('tour-leave-history'));finishTourVisit(); restoreFocus(old.opener); }
}

function hasAnalysisContext(){
  const query=new URLSearchParams(location.search);
  const main=document.querySelector('main');
  return query.has('opportunity')||query.has('historyId')||
    !!document.getElementById('jd')?.value.trim()||!!document.getElementById('resume')?.value.trim()||
    (main?.dataset.pageRead==='ready'&&main.dataset.tourInventory==='analysis'&&main.dataset.tourCount!=='0');
}

function moduleIsBusy(topic) {
  if (!atModuleLanding(topic) || window.opener) return true;
  if (document.querySelector('dialog[open], .workspace[inert], #job-agent[data-open="true"]') || visible('[aria-modal="true"]:not(dialog)')) return true;
  if (topic==='analysis') return hasAnalysisContext();
  // Test edition includes a preloaded résumé; it is not an interrupted editing session.
  if (topic==='resume' && !document.documentElement.hasAttribute('data-acceptance-edition')) return !!document.querySelector('main[data-page-read="ready"]')&&!visible('#resume-empty');
  if(topic==='profile'||topic==='archive'){
    const screen=document.querySelector('.experience-book[data-screen]')?.dataset.screen;
    return !!screen && screen!==(topic==='archive'?'archive':'home');
  }
  return false;
}

async function displayStep(topic, index, opener, direction = 1, automatic = false, resume = null, jobSteps = null) {
  endTour(false, resume);
  let steps = resume?.steps ?? jobSteps ?? topics[topic].steps;
  let step = steps[index];
  if(topic==='assistant'&&!step.target.includes('agent-history-toggle')&&!step.target.includes('agent-sessions')&&step.target!=='#agent-new')document.dispatchEvent(new Event('tour-leave-history'));
  if (location.pathname !== step.page) {
    try { goToTourStep(topic, index); }
    catch { finishTourVisit(); restoreFocus(opener); showResultToast('无法打开下一页教程。',{error:true}); }
    return;
  }

  const run = {topic, index, opener, resume, controller:new AbortController()};
  current = run;
  const signal = run.controller.signal;
  const skipMissing = () => {
    if (current !== run) return;
    if(automatic){endTour(false);finishTourVisit();return;}
    const next = index + direction;
    if (steps[next]?.page===step.page) void displayStep(topic, next, opener, direction, automatic, run.resume, jobSteps);
    else {
      endTour();
      if (!automatic&&!visitShown) showResultToast('当前页面没有可演示的控件。');
    }
  };
  const change = delta => {
    if (current !== run) return;
    const next = index + delta;
    if (next >= 0 && next < steps.length) void displayStep(topic, next, opener, delta, false, run.resume, jobSteps);
    else endTour();
  };

  const initialHash=location.hash, initialTopic=currentTopic();
  const initialResumeId=topic==='resume'?new URLSearchParams(location.search).get('resume'):null;
  const watchRoute = () => {
    const switchedResume=initialResumeId && new URLSearchParams(location.search).get('resume')!==initialResumeId;
    if (current===run && (switchedResume || currentTopic()!==initialTopic ||
        (automatic ? !atModuleLanding(topic) : location.pathname!==step.page || location.hash!==initialHash))) endTour();
  };
  window.navigation?.addEventListener('currententrychange', watchRoute, {signal});
  window.addEventListener('popstate', watchRoute, {signal});
  window.addEventListener('hashchange', watchRoute, {signal});
  window.addEventListener('pagehide', () => { document.body.removeAttribute('data-tour-keyboard'); endTour(false); finishTourVisit(); }, {signal, once:true});
  const cancelPendingTour = () => { endTour(false); finishTourVisit(); };
  if (automatic) {
    const checkLanding=()=>{if(current===run && moduleIsBusy(topic))cancelPendingTour();};
    if(moduleIsBusy(topic)){cancelPendingTour();return;}
    const observer=new MutationObserver(checkLanding);
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','aria-modal','data-screen','data-open','inert']});
    signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
    document.addEventListener('tour-inventory-changed',checkLanding,{signal});
    document.addEventListener('beforetoggle',event=>{
      if(event.newState==='open' && event.target.matches('dialog,[role="dialog"],[role="menu"],[role="listbox"]'))cancelPendingTour();
    },{capture:true,signal});
    // The user may open a dialog or start typing while the tour assets load.
    const yieldToUser = event => { if (event.isTrusted && !run.driver) cancelPendingTour(); };
    window.addEventListener('pointerdown', yieldToUser, {capture:true, passive:true, signal});
    window.addEventListener('keydown', yieldToUser, {capture:true, signal});
  }
  window.addEventListener('pointerdown', () => document.body.removeAttribute('data-tour-keyboard'), {capture:true, passive:true, signal});
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if(step.choiceMenu && visible(step.target)?.getAttribute('aria-expanded')==='true')return;
      event.preventDefault(); event.stopImmediatePropagation(); endTour();
    } else if (run.driver && event.isTrusted && ['Tab','Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) {
      document.body.setAttribute('data-tour-keyboard','');
    }
  }, {capture:true, signal});

  if (!await waitForTarget('main[data-page-read=ready]:not([inert])', signal, 15000)) {
    if(current===run){if(automatic)cancelPendingTour();else endTour();}
    return;
  }
  if (signal.aborted) return;
  if (document.querySelector('dialog[open]')) { if (automatic) cancelPendingTour(); else endTour(); return; }
  if(automatic && moduleIsBusy(topic)){cancelPendingTour();return;}
  if (topic==='jobs' && !jobSteps && visible(emptyJobPoolIntro.target,true)) {
    // The unfiltered, truly empty collection alone renders this action. Keep
    // the cross-page source lesson in its original position for handoff.
    jobSteps=[emptyJobPoolIntro,...steps.filter(entry=>entry.target!=='#discovery-refresh')];
    steps=jobSteps;step=steps[index];
  }
  if (topic === 'resumes') {
    const viewSteps = visible('.ro-picker') ? resumeLibraryTours.optimization :
      visible('.rm-detail-tabs') ? resumeLibraryTours.detail :
      visible('.resume-management[data-resume-inventory="empty"] #rm-create') ? resumeLibraryTours.empty : null;
    if (viewSteps) {
      steps = viewSteps.filter(entry => !entry.optional || visible(entry.target, entry.allowDisabled))
        .map(entry => ({page:topics.resumes.page, ...entry}));
      step = steps[index];
      if (!step) { endTour(); return; }
    }
  }
  if (topic === 'resume') {
    if (!run.resume) {
      const {captureResumePreviewZoom}=await import('./preparation-client.mjs');
      if (signal.aborted) return;
      run.resume=createResumeTour(steps,captureResumePreviewZoom());
    }
    steps = run.resume.steps;
    step = steps[index];
    run.resume.prepare(step);
    if (run.resume.empty) {
      document.addEventListener('tour-inventory-changed', () => {
        if (document.querySelector('main')?.dataset.tourCount !== '0') endTour();
      }, {signal});
    }
    if (step.pane) {
      let frame;
      window.addEventListener('resize', () => {
        cancelAnimationFrame(frame);
        frame=requestAnimationFrame(() => {
          if (current !== run) return;
          run.resume.prepare(step);
          run.driver?.refresh();
        });
      }, {signal});
      signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
    }
  }
  if((!automatic||document.documentElement.hasAttribute('data-acceptance-edition')) && topic==='jobs' && !visible(step.target)){
    const target=document.querySelector(step.target);
    for(const toggle of document.querySelectorAll('.pool-narrow-toggle')){
      if(!toggle.checkVisibility()||toggle.getAttribute('aria-expanded')!=='false')continue;
      const controls=(toggle.getAttribute('aria-controls')||'').split(/\s+/);
      if(!target||!controls.some(id=>document.getElementById(id)?.contains(target)))continue;
      toggle.click();
      signal.addEventListener('abort',()=>{if(toggle.isConnected&&toggle.getAttribute('aria-expanded')==='true')toggle.click();},{once:true});
    }
  }
  if ((step.optional || step.pane) && !visible(step.target, step.allowDisabled)) { skipMissing(); return; }
  if (!await waitForTarget(step.target, signal, 1600, step.allowDisabled)) { skipMissing(); return; }
  try {
    const driver = await loadDriver();
    if (current !== run) return;
    if (!visible(step.target, step.allowDisabled)) { skipMissing(); return; }
    if (automatic && moduleIsBusy(topic)) { cancelPendingTour(); return; }
    const naturalAnchor = visible(step.target, step.allowDisabled);
    const empty = Boolean(naturalAnchor.closest('.ui-empty,#roles-app[data-view=empty],#roles-app[data-view=filtered]'));
    const monthToolbar = Boolean(naturalAnchor.closest('.calendar-a-month-tools'));
    const group = step.actionGroup && visible(step.actionGroup);
    if (group) {
      step = {...step, target:step.actionGroup, interactive:true};
      const list = group.closest('#opportunity-list');
      const originalScroll = list.scrollLeft;
      let activated = false;
      group.scrollIntoView({behavior:'instant', block:'nearest', inline:'end'});
      signal.addEventListener('abort', () => {
        if (!activated && list.isConnected) list.scrollLeft = originalScroll;
      }, {once:true});
      group.addEventListener('click', event => {
        const button = event.target.closest('button:not(:disabled)');
        if (!button || !group.contains(button)) return;
        activated = true;
        endTour();
        button.focus({preventScroll:true});
      }, {capture:true, signal});
    }
    const wholeAutomationTabs = step.target === '#automation-view-tab-history';
    const setCueButton = stepClickCue(wholeAutomationTabs ? {...step,clickCue:false} : step, signal);
    const instance = driver({
      steps:steps.map((entry, i) => {
        const lesson = i === index ? step : entry;
        return {
          element:() => featureRegion(visible(lesson.target, lesson.allowDisabled),lesson),
          disableActiveInteraction:!lesson.interactive,
          popover: (productTourCopy(topic, entry, {empty:i === index && empty, monthToolbar:i === index && monthToolbar})) || {title:lesson.title}
        };
      }),
      animate:false, smoothScroll:false, allowClose:true, allowScroll:true, focus:'popover',
      allowPageInteraction:false, showProgress:false, stagePadding:5, stageRadius:8,
      overlayColor:'#171524', overlayOpacity:0.43, popoverClass:'workbench-tour',
      nextBtnText:'下一步', prevBtnText:'上一步', doneBtnText:'完成', closeBtnLabel:'退出教程',
      showButtons:index === 0 ? ['next','close'] : ['previous','next','close'],
      onNextClick:() => change(1), onPrevClick:() => change(-1), onDoneClick:() => endTour(),
      onElementMissing:() => { queueMicrotask(skipMissing); return false; },
      waitForRemovedElement:500,
      onHighlighted:() => { if(current===run){visitShown=true;markSeen(topic);} },
      onDestroyStarted:() => { if (current === run) endTour(); },
      onPopoverRender:popover => {
        run.card = popover.wrapper;
        enterFloatingSurface(run.card);
        setCueButton(popover.nextButton);
        const firstExperience=step.firstExperience&&visible('[data-book-action="first-experience"]');
        if(firstExperience){
          const enter=document.createElement('button');
          enter.type='button';enter.className='driver-popover-footer-btn';enter.textContent='现在填写';
          enter.onclick=()=>{endTour();queueMicrotask(()=>document.querySelector('[data-book-action="first-experience"]')?.click());};
          popover.nextButton.before(enter);
        }

        if (step.demo) showResumeExample(step.demo, run.resume.example, popover);
        attachTourExample(step.example,popover,signal,()=>requestAnimationFrame(()=>{if(current===run)run.driver?.refresh();}));
        queueMicrotask(()=>{if(current===run&&popover.wrapper.isConnected&&popover.wrapper.checkVisibility()){visitShown=true;markSeen(topic);}});
        popover.wrapper.lang = 'zh-CN';
        popover.closeButton.setAttribute('aria-label','退出教程');
        const navigate = event=>{
          if(event.key!=='Tab')return;
          const targets = group ? [...group.querySelectorAll('button:not(:disabled)')] : step.interactive ? [visible(step.target)] : [];
          const controls=[...targets,...popover.wrapper.querySelectorAll('button,summary,[href],input,select')].filter(el=>el && el.tabIndex>=0 && !el.disabled && el.checkVisibility() && el.getClientRects().length);
          if(!controls.length)return;
          const index=controls.indexOf(document.activeElement);
          event.preventDefault();event.stopPropagation();controls[(index+(event.shiftKey?-1:1)+controls.length)%controls.length].focus();
        };
        popover.wrapper.addEventListener('keydown',navigate,{capture:true,signal});
        if (group) group.addEventListener('keydown',navigate,{capture:true,signal});
      },
      onDestroyed:() => { if (current === run) endTour(); }
    });
    run.driver = instance;
    const region=featureRegion(visible(step.target,step.allowDisabled),step);
    const anchor=visible(step.target,step.allowDisabled);
    // Driver observes the visible frame; its representative control can change independently.
    if(region && region!==anchor){
      const observeAnchor=new MutationObserver(()=>{
        if(current!==run || !region.isConnected)return;
        const replacement=visible(step.target,step.allowDisabled);
        if(!replacement)skipMissing();
        else if(replacement!==anchor)void displayStep(topic,index,opener,direction,automatic,run.resume,jobSteps);
      });
      observeAnchor.observe(region,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
      signal.addEventListener('abort',()=>observeAnchor.disconnect(),{once:true});
    }
    if (!step.interactive || region!==anchor) {
      const block = event => {
        const path=event.composedPath(),inside=path.includes(region),allowed=step.interactive&&path.includes(anchor);
        if (region!==anchor?inside&&!allowed:event.target.closest?.(step.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
      };
      window.addEventListener('click', block, {capture:true, signal});
      window.addEventListener('keydown', event => {
        if (['Enter',' '].includes(event.key)) block(event);
      }, {capture:true, signal});
    }
    if(step.openNext){
      document.addEventListener('click',event=>{
        const trigger=event.target.closest?.(step.target);
        if (trigger) requestAnimationFrame(()=>{
          if(current!==run)return;
          const openedOptionalStep=steps[index+1]?.optional && steps[index+1].target===step.openNext && trigger.getAttribute('aria-expanded')==='true';
          if(visible(step.openNext)||openedOptionalStep)change(1);
        });
      },{capture:true,signal});
    }
    instance.drive(index);
  } catch {
    if (current === run) { endTour(); showResultToast('教程未能打开，请重试。',{error:true}); }
  }
}

export function installPageTour() {
  const launch=document.getElementById('page-tour');
  if(!launch)return;
  const interrupted=finishEntryCheck();
  const automaticVisit=(topic,skip=false)=>{
    if(!topic||hasSeen(topic))return;
    // Claim the first entry even if input, an editor or a dialog supersedes it.
    markSeen(topic);
    if(current)return;
    if(skip||moduleIsBusy(topic)){finishTourVisit();return;}
    visitShown=false;beginTourVisit();void displayStep(topic,0,launch,1,true);
  };
  observeModuleNavigation(automaticVisit);
  const topic=currentTopic();
  if(!topic){launch.hidden=true;finishTourVisit();return;}
  window.addEventListener('pageshow',event=>{if(event.persisted){endTour(false);finishTourVisit();}});
  launch.onclick=event=>{
    document.body.toggleAttribute('data-tour-keyboard',event.isTrusted && event.detail===0);
    visitShown=false;beginTourVisit();void displayStep(currentTopic(),0,launch);
  };
  if(tourArrival){visitShown=true;void displayStep(tourArrival.topic,tourArrival.index,launch);return;}
  if(firstModuleEntry===topic)automaticVisit(topic,interrupted);
}
