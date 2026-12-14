export function createMatchMeter(parent) {
  const meter = document.createElement('span');
  meter.className = 'match-progress-meter';
  meter.role = 'status';
  const label = document.createElement('span');
  const track = document.createElement('span');
  track.className = 'match-progress-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('i');
  track.append(fill);
  meter.append(label, track);
  parent.append(meter);
  let lastRatio;
  return (text, count, total, longestLabel) => {
    if (longestLabel && label.dataset.reserve !== longestLabel) label.dataset.reserve = longestLabel;
    if (label.textContent !== text) label.textContent = text;
    const measured = Number.isFinite(count) && Number.isFinite(total) && total > 0;
    track.hidden = !measured;
    if (measured) {
      const ratio = Math.min(1, Math.max(0, count / total));
      if (ratio !== lastRatio) {
        fill.style.transform = 'scaleX(' + ratio + ')';
        lastRatio = ratio;
      }
    }
  };
}

export function installMatchingProgress() {
  if (location.pathname === '/opportunities' || !document.querySelector('main')) return;
  const panel = document.createElement('aside');
  panel.id = 'global-matching-progress';
  panel.className = 'task-progress-floating matching-progress-floating';
  panel.hidden = true;
  document.body.append(panel);
  const paintMeter = createMatchMeter(panel);
  const link = document.createElement('a');
  link.className = 'workbench-text-link';
  link.textContent = '查看匹配';
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'secondary';
  const stopLabel = '停止本次匹配';
  stop.textContent = stopLabel;
  panel.append(link, stop);

  let pending = false, activeId = null;
  const headers = () => ({'x-profile-key': localStorage.getItem('career-profile-local-key') ?? ''});
  async function refresh() {
    if (pending) return;
    pending = true;
    try {
      const response = await fetch('/api/profile/global-matching?progress', {headers: headers()});
      if (!response.ok) return;
      const {running} = await response.json();
      panel.hidden = !running;
      if (activeId !== (running?.id ?? null)) {
        activeId = running?.id ?? null;
        stop.disabled = false;
        stop.textContent = stopLabel;
        if (running) link.href = '/opportunities?' + new URLSearchParams({matchScope:'match:' + activeId, sort:'matchFit', status:'all'});
      }
      if (running) {
        const text = 'AI 匹配：' + running.processed + ' / ' + running.total + ' 已分析' + (running.stage === 'ranking' ? '，正在排序' : '') + '（' + running.model + '）';
        paintMeter(text, running.processed, running.total);
      }
    } catch {
      // Keep the last confirmed state until the existing progress poll succeeds.
    } finally { pending = false; }
  }
  stop.onclick = async () => {
    const id = activeId;
    if (!id || stop.disabled) return;
    stop.disabled = true;
    try {
      const response = await fetch('/api/profile/global-matching', {method:'POST', headers:{...headers(), 'content-type':'application/json'}, body:JSON.stringify({action:'stop', id})});
      if (!response.ok) throw Error('stop failed');
      await refresh();
    } catch {
      if (activeId === id) {
        stop.disabled = false;
        stop.textContent = '停止失败，点击重试';
      }
    }
  };
  void refresh();
  const timer = setInterval(refresh, 3000);
  addEventListener('pagehide', () => clearInterval(timer), {once:true});
}
