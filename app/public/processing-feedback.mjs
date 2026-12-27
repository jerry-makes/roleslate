// @ts-check
import {showResultToast, clearButtonResultFeedback} from './ui-surfaces.mjs';
import {watchActionFeedback} from './action-feedback.mjs';

/**
 * @param {HTMLButtonElement} button
 * @param {string} label
 */
function showBusy(button, label) {
  const box = button.getBoundingClientRect();
  const reading = /读取|搜索|筛选|更新/.test(label);
  button.style.width = box.width + 'px';
  button.style.height = box.height + 'px';
  button.classList.add('inline-processing');
  if (box.width < 48) button.textContent = '…';
  else if (box.width < 72) button.textContent = reading ? '读取' : '处理';
  else button.textContent = reading ? '读取中' : '处理中';
}

/**
 * Preserve the trigger even if a drawer or a route changes while pending.
 * @param {HTMLButtonElement} button
 */
function snapshot(button) {
  const {innerHTML, disabled} = button;
  button.disabled = true;
  const {width, height} = button.style;
  /** @param {boolean} shown */
  return (shown) => {
    if (!button.isConnected) return;
    if (shown) {
      button.innerHTML = innerHTML;
      button.style.width = width;
      button.style.height = height;
      button.classList.remove('inline-processing');
    }
    button.removeAttribute('aria-busy');
    if (button.isConnected) button.disabled = disabled;
  };
}

// Local action feedback; task ownership and retries remain server-owned.
/**
 * @param {ParentNode} root
 * @param {HTMLElement} status
 * @param {string} label
 * @param {{trigger?:HTMLButtonElement|null,visual?:boolean,delay?:number}} [options]
 * @returns {(options?:{notify?:boolean,restoreFocus?:boolean})=>void}
 */
export function processingFeedback(root, status, label, {trigger=null, visual=true, delay=180} = {}) {
  const channel = status.id !== 'opportunity-status' ? watchActionFeedback(status) : null;
  if (!channel) status.classList.add('action-feedback-live');
  const clicked = trigger?.isConnected && trigger.tagName === 'BUTTON' ? trigger : null;
  if (clicked) clearButtonResultFeedback(clicked);
  channel?.setTrigger(clicked);
  const restore = clicked && snapshot(clicked);
  let shown = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const show = () => {
    if (!clicked?.isConnected) return;
    shown = true;
    showBusy(clicked, label);
  };
  if (clicked) {
    clicked.setAttribute('aria-busy', 'true');
    status.dataset.inlineBusy = 'true';
    if (visual) {
      if (delay > 0) timer = setTimeout(show, delay);
      else show();
    }
  }
  // Existing live region owns regional feedback; do not insert a second block.
  status.setAttribute('aria-busy', 'true');
  status.setAttribute('aria-live', 'polite');
  let finished = false;
  return ({notify=false, restoreFocus=true} = {}) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    restore?.(shown);
    if (restoreFocus && clicked?.isConnected && !clicked.disabled && document.activeElement === document.body) {
      const dialog = clicked.closest('dialog');
      if (!dialog || dialog.open) clicked.focus({preventScroll:true});
    }
    status.removeAttribute('aria-busy');
    delete status.dataset.inlineBusy;
    if (notify && status.textContent) showResultToast(status.textContent);
  };
}

/** @param {Document} root */
export function installFeedbackTriggers(root) {
  /** @type {HTMLElement | null} */
  let trigger = null;
  root.addEventListener('click', event => {
    const target = /** @type {Element} */ (event.target);
    trigger = target.closest?.('button') ?? null;
  }, true);
  root.addEventListener('submit', event => { trigger = event.submitter ?? null; }, true);
  return () => {
    const value = trigger;
    trigger = null;
    return value;
  };
}
