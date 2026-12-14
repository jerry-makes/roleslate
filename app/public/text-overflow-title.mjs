const bindings = new WeakMap();

function refresh(control) {
  const {label, text, always} = bindings.get(control);
  const clipped = label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1;
  if (always || clipped) control.title = text;
  else control.removeAttribute('title');
}

export function overflowTitle(control, label = control, text = label.textContent, always = false) {
  if (!bindings.has(control)) {
    let observer;
    function update() {
      if (control.isConnected) refresh(control);
      else stop();
    }
    function start() {
      update();
      if (!observer) observer = new ResizeObserver(update);
      observer.observe(bindings.get(control).label);
    }
    function stop() {
      observer?.disconnect();
      observer = null;
      if (!bindings.get(control).always) control.removeAttribute('title');
    }
    function leave() {
      if (!control.matches(':focus-within, :hover')) stop();
    }
    control.addEventListener('pointerenter', start);
    control.addEventListener('focusin', start);
    control.addEventListener('pointerleave', leave);
    control.addEventListener('focusout', () => queueMicrotask(leave));
  }
  bindings.set(control, {label, text, always});
  if (always || control.matches(':hover, :focus-within')) refresh(control);
  else control.removeAttribute('title');
}
