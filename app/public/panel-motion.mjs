// Presentation only. Repeated clicks reverse the same panel, not its data.
export function togglePanel(panel, control, expanded = control.getAttribute('aria-expanded') !== 'true') {
  control.setAttribute('aria-expanded', String(expanded));
  panel.getAnimations().forEach(animation => animation.cancel());
  const start = panel.hidden ? 0 : panel.getBoundingClientRect().height;
  panel.hidden = false;
  const end = expanded ? panel.scrollHeight : 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { panel.hidden = !expanded; panel.style.overflow = ''; return; }
  const animation = panel.animate([{height:`${start}px`,opacity:expanded ? 0 : 1}, {height:`${end}px`,opacity:expanded ? 1 : 0}], {duration:240,easing:'ease-out'});
  panel.style.overflow = 'hidden';
  animation.onfinish = () => { panel.hidden = !expanded; panel.style.overflow = ''; };
}
