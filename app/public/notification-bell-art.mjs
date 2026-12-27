// @ts-check
/** @typedef {import('../../ui/src/notification-contract').Clip} Clip */
/** @typedef {import('../../ui/src/notification-contract').ClipData} ClipData */
const clips={
  cycle:()=>import('./notification-clip-cycle.mjs'),
  basketball:()=>import('./notification-clip-basketball.mjs'),
  rope:()=>import('./notification-clip-rope.mjs'),
  wave:()=>import('./notification-clip-wave.mjs'),
};
const svgNS='http://www.w3.org/2000/svg';
const fps=60;
const handoffMs=140;
// Preserve the approved entry edge and trim the unused right margin inside narrow buttons.
const narrowBasketballView='-123.05316455696203 -20 223.05316455696203 122.4';

/** @param {string} base64 @returns {Promise<ClipData>} */
async function decode(base64){
  const bytes=(/** @type {typeof Uint8Array & {fromBase64(data:string):Uint8Array<ArrayBuffer>}} */(Uint8Array)).fromBase64(base64);
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}

/** @param {HTMLElement} target @param {HTMLElement} stage @param {Clip} kind
 * @param {AbortSignal} signal @param {()=>void} done @param {()=>void} [onStarted] */
export async function playNotificationBell(target,stage,kind,signal,done,onStarted){
  const clip=await clips[kind]();
  if(signal.aborted)return;
  const compact=stage.clientWidth<44;
  const art=await decode(compact&&clip.compact?clip.compact:clip.wide);
  if(signal.aborted)return;
  if(!stage.clientWidth||!stage.checkVisibility({checkVisibilityCSS:true})){done();return;}

  const svg=document.createElementNS(svgNS,'svg');
  svg.classList.add('notification-motion-art');
  svg.setAttribute('viewBox',kind==='basketball'&&stage.clientWidth<72?narrowBasketballView:art.box);
  svg.setAttribute('preserveAspectRatio','xMidYMid meet');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');

  let frame=-1,planIndex=-1;
  /** @type {(SVGElement|null)[]} */
  let elements;
  /** @type {number} */
  let raf;
  /** @param {number} index */
  function draw(index){
    if(index===frame)return;
    const row=art.frames[index],nextPlan=row[0];
    const {nodes,fields}=art.plans[nextPlan];
    const previous=nextPlan===planIndex?art.frames[frame]:null;
    if(!previous){
      svg.replaceChildren();
      elements=nodes.map(()=>null);
      nodes.forEach(([parent,tag,attributes],node)=>{
        const element=document.createElementNS(svgNS,tag);
        for(const [name,value] of Object.entries(attributes))element.setAttribute(name,value);
        (parent===-1?svg:/** @type {SVGElement} */(elements[parent])).append(element);
        elements[node]=element;
      });
      planIndex=nextPlan;
    }
    fields.forEach(([node,attr],i)=>{
      const value=/** @type {string} */(row[i+1]);
      if(!previous||previous[i+1]!==value)(/** @type {SVGElement} */(elements[node])).setAttribute(attr,value);
    });
    svg.dataset.frame=String(index);
    frame=index;
  }

  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(raf);
    svg.remove();
    target.removeAttribute('data-notification-motion');
    target.removeAttribute('data-notification-recovering');
  },{once:true});

  const background=getComputedStyle(target).backgroundColor;
  if(background!=='rgba(0, 0, 0, 0)')svg.style.setProperty('--notification-motion-paper',background);
  draw(0);
  stage.append(svg);
  target.dataset.notificationMotion=kind;
  onStarted?.();
  const startedAt=performance.now(),duration=art.frames.length*1000/fps;
  let recovering=false;
  /** @param {number} now */
  function animate(now){
    if(signal.aborted)return;
    const elapsed=Math.max(0,now-startedAt);
    if(elapsed>=duration){done();return;}
    if(!recovering&&elapsed>=duration-handoffMs){
      recovering=true;
      target.setAttribute('data-notification-recovering','');
    }
    draw(Math.floor(elapsed*fps/1000));
    raf=requestAnimationFrame(animate);
  }
  raf=requestAnimationFrame(animate);
}
