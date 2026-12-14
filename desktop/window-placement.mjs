import {join} from 'node:path';
import {atomicJson,readJson} from './settings.mjs';

const positions=new Set(['system','center','top-left','top-right','bottom-left','bottom-right','last','custom']);
const coordinate=n=>Number.isInteger(n)&&Math.abs(n)<=100000;
const point=p=>p&&coordinate(p.x)&&coordinate(p.y);
function sizeOf(value){
  return value&&Number.isSafeInteger(value.width)&&value.width>0&&value.width<=100000&&
    Number.isSafeInteger(value.height)&&value.height>0&&value.height<=100000
    ?{width:value.width,height:value.height}:null;
}
function savedBounds(bounds){
  if(!point(bounds))return null;
  const size=sizeOf(bounds);
  return {x:bounds.x,y:bounds.y,...size,...(size&&bounds.maximized===true?{maximized:true}:{})};
}
function preference(value){
  if(!value||!positions.has(value.mode)||(value.mode==='custom'&&!point(value)))throw Error('invalid_window_placement');
  return value.mode==='custom'?{mode:value.mode,x:value.x,y:value.y}:{mode:value.mode};
}
export async function windowPlacementStore(dir){
  const file=join(dir,'window-placement-v1.json');
  const stored=await readJson(file,{}).catch(()=>({}));
  let pref={mode:'system'},last=savedBounds(stored?.last),queue=Promise.resolve();
  try{pref=preference(stored?.preference);}catch{}
  function update(build){
    const work=queue.then(async()=>{
      const state=build();await atomicJson(file,state);pref=state.preference;last=state.last;
      return {...pref};
    });
    queue=work.catch(()=>{});return work;
  }
  return {get:()=>({...pref}),last:()=>last,save(value){
    const next=preference(value);return update(()=>({preference:next,last}));
  },record(bounds){
    if(!point(bounds))return queue;
    return update(()=>({preference:pref,last:savedBounds(bounds)}));
  }};
}
// Electron's workArea and window bounds are both in device-independent pixels.
export const normalMinimum={minWidth:1120,minHeight:720};
export function windowMinimum(area){
  if(!sizeOf(area))return normalMinimum;
  // Leave room to adjust a restored window even on compact or scaled displays.
  const limit=(available,preferred,floor,inset)=>available>=preferred?preferred:
    Math.min(available,Math.max(floor,available-inset));
  return {minWidth:limit(area.width,normalMinimum.minWidth,390,32),
          minHeight:limit(area.height,normalMinimum.minHeight,600,24)};
}

export function startupBounds(pref={mode:'system'},last,displays,primary,frame){
  const areas=(displays??[]).map(d=>d.workArea).filter(a=>point(a)&&sizeOf(a));
  if(!areas.length)return {};
  const system=!pref||pref.mode==='system';
  const target=system?frame:pref.mode==='last'?last:pref.mode==='custom'?pref:null;
  // Older placement files contain coordinates only and used the 1280 × 900 default.
  const size=sizeOf(frame)??sizeOf(last)??(point(last)?{width:1280,height:900}:{width:1480,height:960});
  const containing=point(target)&&areas.find(a=>target.x>=a.x&&target.x<a.x+a.width&&target.y>=a.y&&target.y<a.y+a.height);
  const area=containing||areas.find(a=>a.x===primary?.workArea?.x&&a.y===primary?.workArea?.y)||areas[0];
  const {minWidth,minHeight}=windowMinimum(area);
  const width=Math.min(Math.max(minWidth,size.width),area.width);
  const height=Math.min(Math.max(minHeight,size.height),area.height);
  const dimensions={width,height,minWidth,minHeight};
  if(system&&!frame)return dimensions; // Let Windows choose the starting monitor and position.
  const dx=area.width-width,dy=area.height-height;
  let x=area.x+Math.round(dx/2),y=area.y+Math.round(dy/2);
  if(containing){
    x=Math.min(area.x+dx,target.x);y=Math.min(area.y+dy,target.y);
  }else if(!system&&pref.mode.includes('-')){
    x=area.x+(pref.mode.endsWith('right')?dx:0);y=area.y+(pref.mode.startsWith('bottom')?dy:0);
  }
  return {x,y,...dimensions};
}

// Monitor changes must not leave a previous display's larger minimum in force.
export function followWorkArea(win,screen){
  let previousArea;
  function fit(moved=false){
    if(win.isDestroyed()||win.isMinimized())return;
    const bounds=win.getBounds(),display=screen.getDisplayMatching(bounds);
    const target=startupBounds({mode:'system'},null,[display],display,bounds);
    if(!target.width)return;
    const area=display.workArea;
    // A resize can itself raise a moved event. On the same screen let Windows
    // handle ordinary dragging and snapping without reapplying rounded bounds.
    if(moved===true&&previousArea&&['x','y','width','height'].every(k=>area[k]===previousArea[k]))return;
    previousArea={...area};
    const [w,h]=win.getMinimumSize();
    if(w!==target.minWidth||h!==target.minHeight)win.setMinimumSize(target.minWidth,target.minHeight);
    if(win.isMaximized()||win.isFullScreen())return;
    // A fractional display scale can add a pixel to the reported outer frame.
    if(bounds.width<target.width||bounds.height<target.height||
       bounds.width>target.width+1||bounds.height>target.height+1)
      win.setBounds({x:target.x,y:target.y,width:target.width,height:target.height});
  }
  const events=['display-added','display-removed','display-metrics-changed'];
  for(const name of events)screen.on(name,fit);
  win.on('moved',()=>fit(true));
  win.on('restore',fit);
  win.on('unmaximize',fit);
  win.once('closed',()=>{for(const name of events)screen.off(name,fit);});
  fit();
}
