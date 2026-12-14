// Phase names originate at the analysis operation that actually runs. Only the fill is estimated.
const analysisPhases = {
  preparing: ['正在准备分析', 0, .06],
  risk: ['正在核对岗位风险', .06, .24],
  requirements: ['正在提取岗位要求', .20, .52],
  resume: ['正在核对分析材料', .53, .94],
  experience: ['正在核对经历', .53, .94],
  supplement: ['正在更新判断', .15, .94],
  saving: ['正在整理分析结果', .92, .95],
};

export function readAnalysisResponse(response,onStage){
  return readProgressResponse(response,event=>{if(Object.hasOwn(analysisPhases,event.stage))onStage(event.stage);});
}
export async function readProgressResponse(response, onEvent) {
  if (!response.headers.get('content-type')?.startsWith('application/x-ndjson')) return response;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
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

export function installAnalysisRunProgress(button, {parent, phases = analysisPhases, completeLabel = '分析已完成'} = {}) {
  const bar = document.createElement('span'), label = document.createElement('strong');
  const track = document.createElement('span'), fill = document.createElement('i');
  bar.className = 'analysis-run-progress';
  track.className = 'analysis-run-track';
  bar.setAttribute('role', 'progressbar');
  bar.hidden = true;
  track.append(fill);
  bar.append(label, track);
  if (parent) parent.append(bar);
  else button.after(bar);
  let timer, phase, value = 0, from = 0, since = 0;
  function title(text) {
    label.textContent = text;
    bar.setAttribute('aria-label', text);
  }
  function draw() {
    if (!bar.isConnected || !phases[phase]) return;
    const [,floor,limit] = phases[phase], age = performance.now() - since;
    const target = floor + (limit - floor) * (1 - Math.exp(-age / 12000));
    value = Math.max(value, Math.min(.95, from + (target - from) * Math.min(1, age / 900)));
    fill.style.transform = 'scaleX(' + value + ')';
    if (limit - value > .0005) timer = setTimeout(draw, 160);
  }
  function reset() {
    clearTimeout(timer);
    phase = null; value = 0;
    bar.hidden = true; if (button) button.hidden = false;
    fill.style.transition = 'none';
    fill.style.transform = 'scaleX(0)';
  }
  function set(next) {
    if (!next) { if (phase && phase !== 'complete') reset(); return; }
    if (!Object.hasOwn(phases, next) || next === phase) return;
    if (phase === 'complete') reset();
    clearTimeout(timer);
    from = value; since = performance.now(); phase = next;
    bar.hidden = false; if (button) button.hidden = true;
    if (fill.style.transition) { fill.getBoundingClientRect(); fill.style.removeProperty('transition'); }
    title(phases[next][0]); draw();
  }
  function complete(previous = value, holdMs = 500) {
    clearTimeout(timer);
    phase = 'complete'; bar.hidden = false; if (button) button.hidden = false;
    fill.style.transition = 'none';
    fill.style.transform = 'scaleX(' + previous + ')';
    fill.getBoundingClientRect();
    fill.style.removeProperty('transition');
    title(completeLabel); fill.style.transform = 'scaleX(1)';
    timer = setTimeout(reset, holdMs);
  }
  return {element:bar, set, reset, complete, get value(){return phase && phase !== 'complete' ? value : null;}};
}
