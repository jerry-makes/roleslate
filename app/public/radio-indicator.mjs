// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';

// Keep the single dot anchored to the selected input, including while the list scrolls.
/** @param {string} className @returns {(radio:Element|null, animate?:boolean)=>void} */
export function createRadioIndicator(className){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','-8 -8 16 16');
  svg.setAttribute('class',className);
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  const dot=/** @type {SVGEllipseElement} */ (document.createElementNS(svg.namespaceURI,'ellipse'));
  dot.setAttribute('rx','4.8');dot.setAttribute('ry','4.8');
  svg.append(dot);
  let frame=0,along=1,across=1;
  /** @param {number} value */
  const smooth=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
  function settle(){
    along=across=1;
    dot.removeAttribute('transform');
  }
  return (radio,animate=false)=>{
    cancelAnimationFrame(frame);
    const previous=animate&&svg.isConnected&&!reducedSurfaceMotion()?dot.getScreenCTM():null;
    if(!radio){svg.remove();settle();return;}
    /** @type {HTMLElement} */ (radio.parentElement).append(svg);
    if(!previous){settle();return;}
    const start=new DOMPoint(previous.e,previous.f).matrixTransform(/** @type {DOMMatrix} */ (svg.getScreenCTM()).inverse());
    const distance=Math.hypot(start.x,start.y);
    if(distance<.03){settle();return;}
    const angle=Math.atan2(-start.y,-start.x)*180/Math.PI;
    const duration=Math.min(470,305+distance*.4),began=performance.now();
    const fromAlong=along,fromAcross=across,dialog=/** @type {HTMLDialogElement} */ (radio.closest('dialog'));
    /** @param {number} now */
    function step(now){
      const t=Math.max(0,(now-began)/duration);
      if(t>=1||!dialog.open||!svg.isConnected||reducedSurfaceMotion()){settle();return;}
      const remaining=1-smooth(t/.77);
      const contact=smooth(1-distance*remaining/8)*(1-smooth((t-.77)/.23));
      const release=smooth(t/.12);
      along=fromAlong+(1-.24*contact-fromAlong)*release;
      across=fromAcross+(1+.17*contact-fromAcross)*release;
      dot.setAttribute('transform',`translate(${start.x*remaining} ${start.y*remaining}) rotate(${angle}) scale(${along} ${across})`);
      frame=requestAnimationFrame(step);
    }
    step(began);
  };
}

// Only opt in stable groups whose input is a direct child of its existing label.
/** @param {HTMLElement} group */
export function installRadioIndicator(group){
  if(!CSS.supports('anchor-scope: --choice-ring'))return;
  group.classList.add('snap-radio-group');
  const place=createRadioIndicator('snap-radio-indicator');
  place(group.querySelector('input[type=radio]:checked'));
  group.addEventListener('change',event=>{
    if(/** @type {Element} */ (event.target).matches('input[type=radio]:checked'))place(/** @type {Element} */ (event.target),true);
  });
}
