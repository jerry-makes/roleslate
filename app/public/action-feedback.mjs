// @ts-check
import {showResultToast} from './ui-surfaces.mjs';

/**
 * @typedef {{setTrigger(value: HTMLElement | null):void,clear():void,dispose():void}} Channel
 * @typedef {{retry?:()=>unknown,canRetry?:()=>boolean}} RetryOptions
 * @typedef {{dismiss?:()=>void}} Notice
 */

/** @type {WeakMap<HTMLElement,Channel>} */
const watched = new WeakMap();

/** @param {string} text */
export const feedbackError = text => /失败|错误|无法|未能|未完成|未保存|未清除|未删除|不被允许|无效|不支持|不能|超时|拒绝|冲突|访问码无|尚未确认|暂未收到|可能含密钥/.test(text);

// Explicit operation channels only. Records, field guidance and consent are not intercepted.
/**
 * @overload
 * @param {HTMLElement} target
 * @param {RetryOptions} [options]
 * @returns {Channel}
 */
/**
 * @overload
 * @param {HTMLElement | null | undefined} target
 * @param {RetryOptions} [options]
 * @returns {Channel | undefined}
 */
/**
 * @param {HTMLElement | null | undefined} target
 * @param {RetryOptions} [options]
 * @returns {Channel | undefined}
 */
export function watchActionFeedback(target, {retry, canRetry} = {}) {
  if (!target) return;
  const current = watched.get(target);
  if (current) return current;
  const node = target;
  node.classList.add('action-feedback-live');
  node.setAttribute('aria-live', 'polite');
  /** @type {string | null} */
  let last = null;
  /** @type {boolean | null} */
  let lastInteractive = null;
  /** @type {Notice | null | undefined} */
  let notice;
  /** @type {HTMLElement | null} */
  let trigger = null;

  function dismiss() {
    notice?.dismiss?.();
    notice = null;
  }

  function paint() {
    const text = node.textContent.trim();
    const interactive = !!node.querySelector('button,a,input,select,textarea');
    if (text === last && interactive === lastInteractive) return;
    last = text;
    lastInteractive = interactive;
    dismiss();
    if (interactive) {
      node.classList.remove('action-feedback-live');
      node.setAttribute('aria-live', 'polite');
      return;
    }
    node.classList.add('action-feedback-live');
    if (!text || /^(正在|处理中|保存中|读取中|等待|已提交，正在)/.test(text)) {
      node.setAttribute('aria-live', 'polite');
      return;
    }

    node.setAttribute('aria-live', 'off');
    const error = feedbackError(text);
    const warning = /^(请|先|尚未|还没有|需要)|其他任务正在|已有任务正在/.test(text);
    const again = retry && (!canRetry || canRetry()) ? retry : undefined;
    const status = /取消|停止/.test(text) ? 'info' : error ? 'error' : warning ? 'warning' : 'success';
    const options = {error, persistent:error, retry:error ? again : undefined, trigger, status};
    notice = showResultToast(text, options);
  }

  let frame = 0;
  const observer = new MutationObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      paint();
    });
  });
  observer.observe(node, {childList:true, characterData:true, subtree:true});
  /** @type {Channel} */
  const api = {
    setTrigger(value) { trigger = value; },
    clear() {
      dismiss();
      node.textContent = '';
      last = '';
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      notice?.dismiss?.();
      watched.delete(node);
    },
  };
  watched.set(node, api);
  paint();
  return api;
}
