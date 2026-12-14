import {showResultToast,clearButtonResultFeedback} from './ui-surfaces.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
// Local action feedback; task ownership and retries remain server-owned.
export function processingFeedback(root, status, label, {trigger=null,visual=true,delay=180}={}) {
  const channel=status.id!=='opportunity-status'?watchActionFeedback(status):null;if(!channel)status.classList.add('action-feedback-live');
  const clicked = trigger?.isConnected && trigger.tagName==='BUTTON' ? trigger : null;
  if(clicked)clearButtonResultFeedback(clicked);
  channel?.setTrigger(clicked);
  const original = clicked?.innerHTML;
  const buttons = clicked ? [[clicked,clicked.disabled]] : [];
  for (const [item] of buttons) item.disabled = true;
  const width=clicked?.style.width,height=clicked?.style.height;
  let shown=false,timer;
  const show=()=>{if(!clicked?.isConnected)return;shown=true;const box=clicked.getBoundingClientRect(),reading=/读取|搜索|筛选|更新/.test(label);clicked.style.width=box.width+'px';clicked.style.height=box.height+'px';clicked.classList.add('inline-processing');clicked.textContent=box.width<48?'…':box.width<72?(reading?'读取':'处理'):(reading?'读取中':'处理中');};
  if (clicked) {clicked.setAttribute('aria-busy','true');status.dataset.inlineBusy='true';if(visual){if(delay>0)timer=setTimeout(show,delay);else show();}}
  // Existing live region owns regional feedback; do not insert a second block.
  status.setAttribute("aria-busy", "true"); status.setAttribute("aria-live", "polite");
  let finished=false;
  return ({notify=false,restoreFocus=true}={}) => {
    if(finished)return;finished=true;clearTimeout(timer);
    if (clicked?.isConnected) {if(shown){clicked.innerHTML=original;clicked.style.width=width;clicked.style.height=height;clicked.classList.remove('inline-processing');}clicked.removeAttribute('aria-busy');}
    for (const [item, disabled] of buttons) if (item.isConnected) item.disabled = disabled;
    if(restoreFocus&&clicked?.isConnected&&!clicked.disabled&&document.activeElement===document.body&&(!clicked.closest('dialog')||clicked.closest('dialog').open))clicked.focus({preventScroll:true});
    status.removeAttribute("aria-busy");
    delete status.dataset.inlineBusy;
    if (notify && status.textContent) {
      showResultToast(status.textContent);
    }
  };
}
export function installFeedbackTriggers(root){let trigger=null;root.addEventListener('click',event=>{trigger=event.target.closest?.('button')??null;},true);root.addEventListener('submit',event=>{trigger=event.submitter??null;},true);return ()=>{const value=trigger;trigger=null;return value;};}
