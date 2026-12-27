// @ts-check
/** @typedef {{label:HTMLElement,text:string,always:boolean}} Binding */
/** @type {WeakMap<HTMLElement,Binding>} */
const bindings = new WeakMap();

/** @param {HTMLElement} control */
function binding(control){
  return /** @type {Binding} */(bindings.get(control));
}

/** @param {HTMLElement} control */
function refresh(control) {
  const {label, text, always} = binding(control);
  const clipped = label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1;
  if (always || clipped) control.title = text;
  else control.removeAttribute('title');
}

/** @param {HTMLElement} control @param {HTMLElement} [label] */
export function overflowTitle(control, label = control, text = label.textContent, always = false) {
  if (!bindings.has(control)) {
    /** @type {ResizeObserver|null|undefined} */
    let observer;
    function update() {
      if (control.isConnected) refresh(control);
      else stop();
    }
    function start() {
      update();
      if (!observer) observer = new ResizeObserver(update);
      observer.observe(binding(control).label);
    }
    function stop() {
      observer?.disconnect();
      observer = null;
      if (!binding(control).always) control.removeAttribute('title');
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
