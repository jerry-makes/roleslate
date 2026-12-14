import {showResultToast} from './ui-surfaces.mjs';
const watched=new WeakMap();
export const feedbackError=text=>/失败|错误|无法|未能|未完成|未保存|未清除|未删除|不被允许|无效|不支持|不能|超时|拒绝|冲突|访问码无|尚未确认|暂未收到|可能含密钥/.test(text);
// Explicit operation channels only. Records, field guidance and consent are not intercepted.
export function watchActionFeedback(target,{retry,canRetry}={}){
 if(!target||watched.has(target))return watched.get(target);
 target.classList.add('action-feedback-live');target.setAttribute('aria-live','polite');
 let last=null,lastInteractive=null,notice,trigger=null;const paint=()=>{const text=target.textContent.trim(),interactive=!!target.querySelector('button,a,input,select,textarea');if(text===last&&interactive===lastInteractive)return;last=text;lastInteractive=interactive;notice?.dismiss?.();notice=null;if(interactive){target.classList.remove('action-feedback-live');target.setAttribute('aria-live','polite');return;}target.classList.add('action-feedback-live');if(!text||/^(正在|处理中|保存中|读取中|等待|已提交，正在)/.test(text)){target.setAttribute('aria-live','polite');return;}target.setAttribute('aria-live','off');const error=feedbackError(text),warning=/^(请|先|尚未|还没有|需要)|其他任务正在|已有任务正在/.test(text),again=retry&&(!canRetry||canRetry())?retry:undefined;notice=showResultToast(text,{error,persistent:error,retry:error?again:undefined,trigger,status:/取消|停止/.test(text)?'info':error?'error':warning?'warning':'success'});};
 let frame=0;const observer=new MutationObserver(()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});});observer.observe(target,{childList:true,characterData:true,subtree:true});
 const api={setTrigger(value){trigger=value;},clear(){notice?.dismiss?.();notice=null;target.textContent='';last='';},dispose(){observer.disconnect();cancelAnimationFrame(frame);notice?.dismiss?.();watched.delete(target);}};watched.set(target,api);paint();return api;
}
