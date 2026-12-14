// Independent of module imports: a failed entry module must still offer recovery.
(() => {
  // Delay visibility, not completion. This also works when all motion is disabled.
  const reveal = setTimeout(() => {
    if (!document.querySelector('main[data-page-read="loading"]')) return;
    const skeleton = document.getElementById('page-read-indicator');
    if (skeleton) skeleton.hidden = false;
  }, 140);
  const timer = setTimeout(() => {
    if (!document.querySelector('main[data-page-read="loading"]')) return;
    const recovery = document.querySelector('.page-read-recovery');
    if (recovery) recovery.hidden = false;
  }, 15000);
  const clear = () => {clearTimeout(reveal);clearTimeout(timer);};
  document.addEventListener('page-read-settled', clear, {once: true});
  addEventListener('pagehide', clear, {once: true});
})();
