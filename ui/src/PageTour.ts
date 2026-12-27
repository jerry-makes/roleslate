import type {Driver,driver as makeDriver} from 'driver.js';
import type {PageStep, PageLesson} from './TourTargets';
import {tourTarget as visible,createResumeTour,stepClickCue,waitForTarget,restoreTourFocus as restoreFocus} from './TourTargets';

type Module=typeof import('../../app/public/product-tour-topics.mjs');
type Topic=keyof Module['topics'];
type Examples=typeof import('../../app/public/product-tour-examples.mjs');
type Sections=typeof import('../../app/public/product-tour-sections.mjs');
type Editor=ReturnType<typeof createResumeTour>;
interface Visit {
  topic:Topic; index:number; opener:HTMLElement;
  resume:Editor|null; controller:AbortController;
  driver?:Driver; card?:HTMLElement; disposeExample?:()=>void;
}
interface GuideHost {
  sections:Sections;
  entries:Module;
  examples:Examples;
  loadDriverModule():Promise<{driver:typeof makeDriver}>;
  loadEditor():Promise<{captureResumePreviewZoom:()=>()=>boolean}>;
  featureRegion:typeof import('../../app/public/tour-feature-region.mjs').featureRegion;
  productTourCopy:typeof import('../../app/public/product-tour-copy.mjs').productTourCopy;
  showResultToast(message:string,options?:{error:boolean}):void;
  enterFloatingSurface(node:HTMLElement):void;
  removeFloatingSurface(node:HTMLElement):void;
  reducedSurfaceMotion():boolean;
}

export function createPageTour(host:GuideHost){
  const {enterFloatingSurface,removeFloatingSurface,reducedSurfaceMotion,featureRegion,productTourCopy,showResultToast}=host;
  const {emptyJobPoolIntro,emptyResumeIntro,emptyResumeLessons,resumeLibraryTours}=host.sections;
  const {attachTourExample,showResumeExample}=host.examples;
  const {topics,currentTopic,hasSeen,markSeen,firstModuleEntry,atModuleLanding,observeModuleNavigation,
         finishEntryCheck,tourArrival,beginTourVisit,finishTourVisit,goToTourStep}=host.entries;
  let current:Visit|null=null;
  let assets:Promise<typeof makeDriver>|null=null;
  let visitShown=false;

  function loadDriver() {
    if (!assets) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = '/vendor/driver.css';
      let timer:number;
      const deadline = new Promise<never>((_, reject) => { timer = window.setTimeout(reject, 5000); });
      const styled = new Promise((resolve, reject) => {
        css.onload = resolve;
        css.onerror = reject;
      });
      document.head.append(css);
      assets = Promise.race([Promise.all([host.loadDriverModule(), styled]), deadline])
        .then(([module]) => module.driver).finally(() => clearTimeout(timer))
        .catch(error => { css.remove(); assets = null; throw error; });
    }
    return assets;
  }

  function endTour(restore = true, continuingResume:Editor|null = null) {
    if (restore) document.body.removeAttribute('data-tour-keyboard');
    const old = current;
    current = null;
    if (!old) return;
    if(old.driver && document.querySelector('.workbench-tour')?.checkVisibility() && document.querySelector('.driver-active-element'))markSeen(old.topic);
    const card = restore && !reducedSurfaceMotion() ? old.card : null;
    const rect = card?.isConnected ? card.getBoundingClientRect() : null;
    old.controller.abort();
    old.driver?.destroy();
    if (rect?.width && card && !card.isConnected) {
      // Driver has already released its focus trap and spotlight. Fade only the
      // original card at its last position, outside the accessible/interactive tree.
      card.inert = true;
      card.setAttribute('aria-hidden','true');
      card.removeAttribute('id');
      for(const child of card.querySelectorAll('[id]'))child.removeAttribute('id');
      Object.assign(card.style,{position:'fixed',inset:'auto',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',pointerEvents:'none'});
      document.body.append(card);
      removeFloatingSurface(card);
      if(old.disposeExample)void Promise.allSettled(card.getAnimations().map(a=>a.finished)).then(old.disposeExample);
    }else old.disposeExample?.();
    if (old.resume && old.resume !== continuingResume) old.resume.restore();
    if (restore) { document.dispatchEvent(new Event('tour-leave-history'));finishTourVisit(); restoreFocus(old.opener); }
  }

  function hasAnalysisContext(){
    const query=new URLSearchParams(location.search);
    const main=document.querySelector('main');
    return query.has('opportunity')||query.has('historyId')||
      !!(document.getElementById('jd') as HTMLTextAreaElement|null)?.value.trim()||!!(document.getElementById('resume') as HTMLTextAreaElement|null)?.value.trim()||
      (main?.dataset.pageRead==='ready'&&main.dataset.tourInventory==='analysis'&&main.dataset.tourCount!=='0');
  }

  function moduleIsBusy(topic:Topic) {
    if (!atModuleLanding(topic) || window.opener) return true;
    if (document.querySelector('dialog[open], .workspace[inert], #job-agent[data-open="true"]') || visible('[aria-modal="true"]:not(dialog)')) return true;
    if (topic==='analysis') return hasAnalysisContext();
    // Test edition includes a preloaded résumé; it is not an interrupted editing session.
    if (topic==='resume' && !document.documentElement.hasAttribute('data-acceptance-edition')) return !!document.querySelector('main[data-page-read="ready"]')&&!visible('#resume-empty');
    if(topic==='profile'||topic==='archive'){
      const screen=document.querySelector<HTMLElement>('.experience-book[data-screen]')?.dataset.screen;
      return !!screen && screen!==(topic==='archive'?'archive':'home');
    }
    return false;
  }

  async function displayStep(topic:Topic, index:number, opener:HTMLElement, direction = 1, automatic = false, resume:Editor|null = null, jobSteps:PageLesson[]|null = null) {
    endTour(false, resume);
    let steps:PageLesson[] = resume?.steps ?? jobSteps ?? topics[topic].steps;
    let step = steps[index];
    if(topic==='assistant'&&!step.target.includes('agent-history-toggle')&&!step.target.includes('agent-sessions')&&step.target!=='#agent-new')document.dispatchEvent(new Event('tour-leave-history'));
    if (location.pathname !== step.page) {
      try { goToTourStep(topic, index); }
      catch { finishTourVisit(); restoreFocus(opener); showResultToast('无法打开下一页教程。',{error:true}); }
      return;
    }

    const run:Visit = {topic, index, opener, resume, controller:new AbortController()};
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
    const change = (delta:number) => {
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
    (window as Window & {navigation?:EventTarget}).navigation?.addEventListener('currententrychange', watchRoute, {signal});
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
        if(event.newState==='open' && (event.target as Element).matches('dialog,[role="dialog"],[role="menu"],[role="listbox"]'))cancelPendingTour();
      },{capture:true,signal});
      // The user may open a dialog or start typing while the tour assets load.
      const yieldToUser = (event:Event) => { if (event.isTrusted && !run.driver) cancelPendingTour(); };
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
      const viewSteps:PageStep[]|null = visible('.ro-picker') ? resumeLibraryTours.optimization :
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
        const {captureResumePreviewZoom}=await host.loadEditor();
        if (signal.aborted) return;
        run.resume=createResumeTour(steps,captureResumePreviewZoom(),[emptyResumeIntro,...emptyResumeLessons]);
      }
      steps = run.resume.steps;
      step = steps[index];
      run.resume!.prepare(step);
      if (run.resume.empty) {
        document.addEventListener('tour-inventory-changed', () => {
          if (document.querySelector('main')?.dataset.tourCount !== '0') endTour();
        }, {signal});
      }
      if (step.pane) {
        let frame:number;
        window.addEventListener('resize', () => {
          cancelAnimationFrame(frame);
          frame=requestAnimationFrame(() => {
            if (current !== run) return;
            run.resume!.prepare(step);
            run.driver?.refresh();
          });
        }, {signal});
        signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
      }
    }
    if((!automatic||document.documentElement.hasAttribute('data-acceptance-edition')) && topic==='jobs' && !visible(step.target)){
      const target=document.querySelector(step.target);
      for(const toggle of document.querySelectorAll<HTMLElement>('.pool-narrow-toggle')){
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
      const naturalAnchor=visible(step.target, step.allowDisabled);
      if (!naturalAnchor) { skipMissing(); return; }
      if (automatic && moduleIsBusy(topic)) { cancelPendingTour(); return; }
      const empty = Boolean(naturalAnchor.closest('.ui-empty,#roles-app[data-view=empty],#roles-app[data-view=filtered]'));
      const monthToolbar = Boolean(naturalAnchor.closest('.calendar-a-month-tools'));
      const group = step.actionGroup && visible(step.actionGroup);
      if (group) {
        step = {...step, target:step.actionGroup!, interactive:true};
        const list = group.closest('#opportunity-list')!;
        const originalScroll = list.scrollLeft;
        let activated = false;
        group.scrollIntoView({behavior:'instant', block:'nearest', inline:'end'});
        signal.addEventListener('abort', () => {
          if (!activated && list.isConnected) list.scrollLeft = originalScroll;
        }, {once:true});
        group.addEventListener('click', event => {
          const button = (event.target as Element).closest<HTMLButtonElement>('button:not(:disabled)');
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
            // driver.js allows an absent anchor at runtime via onElementMissing.
            element:() => featureRegion(visible(lesson.target, lesson.allowDisabled),lesson) as Element,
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
            enter.onclick=()=>{endTour();queueMicrotask(()=>document.querySelector<HTMLElement>('[data-book-action="first-experience"]')?.click());};
            popover.nextButton.before(enter);
          }

          if (step.demo) run.disposeExample=showResumeExample(step.demo, run.resume!.example, popover);
          attachTourExample(step.example,popover,signal,()=>requestAnimationFrame(()=>{if(current===run)run.driver?.refresh();}));
          queueMicrotask(()=>{if(current===run&&popover.wrapper.isConnected&&popover.wrapper.checkVisibility()){visitShown=true;markSeen(topic);}});
          popover.wrapper.lang = 'zh-CN';
          popover.closeButton.setAttribute('aria-label','退出教程');
          const navigate = (event:KeyboardEvent)=>{
            if(event.key!=='Tab')return;
            const targets = group ? [...group.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')] : step.interactive ? [visible(step.target)] : [];
            const controls=[...targets,...popover.wrapper.querySelectorAll<HTMLElement>('button,summary,[href],input,select')].filter((el):el is HTMLElement=>!!el && el.tabIndex>=0 && !(el as HTMLElement & {disabled?:boolean}).disabled && el.checkVisibility() && el.getClientRects().length>0);
            if(!controls.length)return;
            const index=controls.indexOf(document.activeElement as HTMLElement);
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
        const block = (event:Event) => {
          const path=event.composedPath(),inside=path.includes(region!),allowed=step.interactive&&path.includes(anchor!);
          if (region!==anchor?inside&&!allowed:(event.target as Element).closest?.(step.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
        };
        window.addEventListener('click', block, {capture:true, signal});
        window.addEventListener('keydown', event => {
          if (['Enter',' '].includes(event.key)) block(event);
        }, {capture:true, signal});
      }
      if(step.openNext){
        document.addEventListener('click',event=>{
          const trigger=(event.target as Element).closest?.(step.target);
          if (trigger) requestAnimationFrame(()=>{
            if(current!==run)return;
            const openedOptionalStep=steps[index+1]?.optional && steps[index+1].target===step.openNext && trigger.getAttribute('aria-expanded')==='true';
            if(visible(step.openNext!)||openedOptionalStep)change(1);
          });
        },{capture:true,signal});
      }
      instance.drive(index);
    } catch {
      if (current === run) { endTour(); showResultToast('教程未能打开，请重试。',{error:true}); }
    }
  }

  return function installPageTour() {
    const launch=document.getElementById('page-tour');
    if(!launch)return;
    const interrupted=finishEntryCheck();
    const automaticVisit=(topic:Topic,skip=false)=>{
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
      visitShown=false;beginTourVisit();void displayStep(currentTopic() as Topic,0,launch);
    };
    if(tourArrival){visitShown=true;void displayStep(tourArrival.topic,tourArrival.index,launch);return;}
    if(firstModuleEntry===topic)automaticVisit(topic,interrupted);
  };
}
