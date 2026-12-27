import {mountView} from './mount-rows';
import {regionBox,surfaceSpace,visible} from './RoadmapRegion';

type Point={x:number;y:number};
type Target=(HTMLElement | SVGElement) & {disabled?:boolean;click():void};
interface Gesture {
  surface:HTMLElement;
  button:Target;
  valid():boolean;
  showTarget(box:DOMRect|false|null):void;
  clearTarget():void;
  from?:Point|null;
  scrollTarget?:HTMLElement|SVGElement;
  activate?():unknown;
}

// Keep the pointer and hotspot from the workbench tour.
function DemoPointer() {
  return <>
    <svg width="42" height="48" viewBox="0 0 42 48" aria-hidden="true">
      <path d="M3 3 L36 25 L21.5 28 L30 42 L23 45 L15 31 L3.5 40 Z"
        fill="#101114" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round"/>
    </svg>
    <span className="roadmap-demo-ring"/>
  </>;
}

// Hidden/minimized windows can throttle rAF to one frame per second. Don't
// let a layout poll depend on that cadence. Cancel the losing callback.
export const roadmapFrame=()=>new Promise<void>(resolve=>{
  const finish=()=>{clearTimeout(timer);cancelAnimationFrame(id);resolve()};
  const id=requestAnimationFrame(finish),timer=setTimeout(finish,75);
});
const frame=roadmapFrame;
const clip=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const center=(r:DOMRectReadOnly)=>({x:r.x+r.width/2,y:r.y+r.height/2});

export async function playRoadmapClick({surface,button,valid,showTarget,clearTarget,from,scrollTarget=button,activate=()=>button.click()}:Gesture,reducedSurfaceMotion:()=>boolean){
  const canClick=()=>valid()&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'&&visible(button);
  if(!canClick())return null;
  let hit=regionBox([button]);
  const full=button.getBoundingClientRect();
  if(!hit||hit.width<full.width-1||hit.height<full.height-1){
    button.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    await frame();
  }
  if(!canClick()||!(hit=regionBox([button])))return null;
  if(reducedSurfaceMotion()){const point=center(hit);await activate();return point}
  const measure=()=>{
    if(!valid())return null;
    const hit=canClick()&&regionBox([button]);
    showTarget(hit&&(regionBox([scrollTarget])??hit));
    return hit?center(hit):null;
  };
  // Let a moving trigger finish entering before aiming the pointer. Keep
  // tracking the spotlight, and never block on a paused or looping animation.
  const moving=button.getAnimations().filter(a=>(a.effect as KeyframeEffect|null)?.target===button&&
    Number.isFinite(a.effect!.getComputedTiming().endTime)&&
    (a.effect as KeyframeEffect).getKeyframes().some(k=>k.transform||k.translate));
  const settleBy=performance.now()+1000;
  while(moving.some(a=>a.playState==='running')&&performance.now()<settleBy){
    if(!measure())return null;
    await frame();
  }
  if(!canClick())return null;
  const start=from??{x:innerWidth/2,y:innerHeight/2};
  const cursor=document.createElement('div');cursor.className='roadmap-demo-cursor';cursor.setAttribute('aria-hidden','true');
  const unmount=mountView(cursor,<DemoPointer/>);
  const remove=()=>{cursor.remove();unmount();};
  const place=(x:number,y:number)=>{const space=surfaceSpace(surface);cursor.style.left=space.x(x)+'px';cursor.style.top=space.y(y)+'px'};
  surface.querySelector('.roadmap-demo-release')?.remove();
  place(start.x,start.y);surface.append(cursor);
  surface.dataset.pointing='move';
  const wait=async (ms:number,stay?:boolean)=>{
    const until=performance.now()+ms;
    do{
      const point=measure();if(!point)return null;
      if(stay)place(point.x,point.y);
      if(performance.now()>=until)return point;
      await frame();
    }while(valid());
    return null;
  };
  try{
    let end=from?measure():await wait(90);
    if(!end)return null;
    const distance=Math.hypot(end.x-start.x,end.y-start.y),duration=clip(240+distance*.76,300,820);
    const began=performance.now();cursor.dataset.phase='move';
    while(canClick()){
      const t=clip((performance.now()-began)/duration,0,1),progress=1-(1-t)**2.2;
      end=measure();if(!end)return null;
      const dx=end.x-start.x,dy=end.y-start.y,n=Math.max(1,Math.hypot(dx,dy));
      const arc=Math.sin(Math.PI*progress)*Math.min(34,n*.095)*(dx>0?-1:1);
      place(clip(start.x+progress*dx-arc*dy/n,1,innerWidth-1),clip(start.y+progress*dy+arc*dx/n,1,innerHeight-1));
      if(t===1)break;
      await frame();
    }
    end=await wait(105,true);if(!end)return null;
    cursor.dataset.phase='press';surface.dataset.pointing='press';
    // The SVG reaches the downstroke at 40% of the 145 ms animation.
    // Start the action while that feedback is visible, not after release.
    const pressedAt=performance.now();
    await frame();
    end=await wait(Math.max(1,58-(performance.now()-pressedAt)),true);
    if(!end||!canClick())return null;
    await activate();
    return end;
  } finally {
    // Keep the release ripple playing without delaying the action or
    // leaving a second interactive pointer for the next step.
    if(valid()&&cursor.dataset.phase==='press'){
      cursor.classList.replace('roadmap-demo-cursor','roadmap-demo-release');
      setTimeout(remove,90);
    }else remove();
    delete surface.dataset.pointing;
    if(valid())clearTarget();
  }
}
