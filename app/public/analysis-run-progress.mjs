// @ts-check
import {createRunProgress} from './appearance-page.mjs';

/**
 * @import {Bands, ProgressPlacement} from '../../ui/src/RunProgress.tsx'
 * @typedef {{stage?:string, [key:string]:unknown}} ProgressEvent
 */

// Phase names originate at the analysis operation that actually runs. Only the fill is estimated.
/** @type {Bands} */
const analysisPhases = {
  preparing: ['正在准备分析', 0, .06],
  risk: ['正在核对岗位风险', .06, .24],
  requirements: ['正在提取岗位要求', .20, .52],
  resume: ['正在核对分析材料', .53, .94],
  experience: ['正在核对经历', .53, .94],
  supplement: ['正在更新判断', .15, .94],
  saving: ['正在整理分析结果', .92, .95],
};

/** @param {Response} response @param {(stage:string)=>void} onStage */
export function readAnalysisResponse(response,onStage){
  return readProgressResponse(response,event=>{if(Object.hasOwn(analysisPhases,/** @type {string} */ (event.stage)))onStage(/** @type {string} */ (event.stage));});
}
/** @param {Response} response @param {(event:ProgressEvent)=>void} onEvent */
export async function readProgressResponse(response, onEvent) {
  if (!response.headers.get('content-type')?.startsWith('application/x-ndjson')) return response;
  const reader = /** @type {ReadableStream<Uint8Array<ArrayBuffer>>} */ (response.body).pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) throw Error('analysis_response_incomplete');
      buffer += value;
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const event = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (Number.isInteger(event.status) && Object.hasOwn(event, 'value')) {
          return {ok:event.status >= 200 && event.status < 300, status:event.status, json:async () => event.value};
        }
        onEvent(event);
      }
    }
  } finally { reader.releaseLock(); }
}

/** @param {HTMLElement|null} button @param {Partial<ProgressPlacement>} [options] */
export function installAnalysisRunProgress(button, {parent, phases = analysisPhases, completeLabel = '分析已完成'} = {}) {
  return createRunProgress(button, {parent, phases, completeLabel});
}
