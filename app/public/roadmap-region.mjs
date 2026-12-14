const margin = 12;
const style = (element, property, value) => {
  if (element.style.getPropertyValue(property) !== value) element.style.setProperty(property, value);
};

export function visible(element) {
  if (!element?.isConnected || !element.checkVisibility({visibilityProperty:true})) return false;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function clipped(element) {
  if (!visible(element)) return null;
  let {left, top, right, bottom} = element.getBoundingClientRect();
  const boundary=element.closest(':popover-open,:modal');
  for(let p=element===boundary?null:element.parentElement;p&&p!==document.body;p=p.parentElement){
    const s = getComputedStyle(p), b = p.getBoundingClientRect();
    if (/auto|scroll|hidden|clip/.test(s.overflowX)) { left = Math.max(left,b.left); right = Math.min(right,b.right); }
    if (/auto|scroll|hidden|clip/.test(s.overflowY)) { top = Math.max(top,b.top); bottom = Math.min(bottom,b.bottom); }
    if(p===boundary)break;
  }
  left = Math.max(0,left); right = Math.min(innerWidth,right);
  top = Math.max(0,top); bottom = Math.min(innerHeight,bottom);
  const root=document.documentElement;
  if(root.hasAttribute('data-roadmap-docked')){
    // Keep native dialogs in place. When both cannot fit, reserve the edge
    // opposite the controls being explained and light only the visible part.
    const reserve=parseFloat(root.style.getPropertyValue('--roadmap-reserve'))||0;
    if(element.dataset.roadmapDemo==='footer')top=Math.max(top,reserve);
    else bottom=Math.min(bottom,viewportHeight()-reserve);
  }
  return right > left && bottom > top ? {left,right,top,bottom} : null;
}

export function regionBox(elements) {
  const boxes = elements.map(clipped).filter(Boolean);
  if (!boxes.length) return null;
  const left=Math.min(...boxes.map(b=>b.left)), top=Math.min(...boxes.map(b=>b.top));
  const right=Math.max(...boxes.map(b=>b.right)), bottom=Math.max(...boxes.map(b=>b.bottom));
  return new DOMRect(left,top,right-left,bottom-top);
}

export function surfaceSpace(surface){
  const bounds=surface.getBoundingClientRect(),width=surface.clientWidth,height=surface.clientHeight;
  return {x:(v)=>(v-bounds.x)/(bounds.width/width||1),y:(v)=>(v-bounds.y)/(bounds.height/height||1),width,height,stamp:[bounds.x,bounds.y,bounds.width,bounds.height].join(' ')};
}

export function spotlight(surface, proxy, box) {
  if (!box) {
    surface.style.removeProperty('--roadmap-hole');
    proxy.style.width='0';proxy.style.height='0';delete proxy.dataset.bounds;
    return;
  }
  const round=n=>Math.round(n*2)/2;
  const [x,y,w,h]=[box.x,box.y,box.width,box.height].map(round);
  // Convert viewport rectangles to the clip path's local coordinates.
  const space=surfaceSpace(surface);
  const stamp=[x,y,w,h,space.stamp].join(' ');
  if(proxy.dataset.bounds===stamp)return;
  proxy.dataset.bounds=stamp;
  for(const [key,v] of Object.entries({left:x,top:y,width:w,height:h}))proxy.style[key]=v+'px';
  const l=space.x(x-5),t=space.y(y-5),r=space.x(x+w+5),b=space.y(y+h+5),radius=Math.min(8,(r-l)/2,(b-t)/2);
  // One even-odd path: neither closing nor opening a hole changes the opacity of the surrounding surface.
  const outer='M-1 -1H'+(space.width+1)+'V'+(space.height+1)+'H-1Z';
  const hole='M'+(l+radius)+' '+t+'H'+(r-radius)+'Q'+r+' '+t+' '+r+' '+(t+radius)+'V'+(b-radius)+'Q'+r+' '+b+' '+(r-radius)+' '+b+'H'+(l+radius)+'Q'+l+' '+b+' '+l+' '+(b-radius)+'V'+(t+radius)+'Q'+l+' '+t+' '+(l+radius)+' '+t+'Z';
  style(surface,'--roadmap-hole','path(evenodd,"'+outer+hole+'")');
}

const viewportWidth=()=>Math.min(innerWidth,visualViewport?.width??innerWidth);
const viewportHeight=()=>Math.min(innerHeight,visualViewport?.height??innerHeight);
export function insideViewport(b) {
  return b.left>=margin-1&&b.top>=margin-1&&b.right<=viewportWidth()-margin+1&&b.bottom<=viewportHeight()-margin+1;
}
export function separate(a,b) {
  return !b || a.right+margin<=b.left+1 || b.right+margin<=a.left+1 ||
    a.bottom+margin<=b.top+1 || b.bottom+margin<=a.top+1;
}
function room(box,w,h,last){
  const at=([x,y])=>new DOMRect(Math.round(x),Math.round(y),w,h);
  const safe=r=>insideViewport(r)&&separate(r,box);
  // The prior card only breaks ties between positions adjacent to this target.
  const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
  const width=viewportWidth(),height=viewportHeight();
  const centerX=(width-w)/2,centerY=(height-h)/2;
  if(!box)return at([centerX,centerY]);
  const cx=clamp((box.left+box.right-w)/2,margin,width-w-margin);
  const cy=clamp((box.top+box.bottom-h)/2,margin,height-h-margin);
  const candidates=[[cx,box.bottom+margin],[cx,box.top-h-margin],[box.left-w-margin,cy],[box.right+margin,cy]].map(at).filter(safe);
  if(last)candidates.sort((a,b)=>Math.hypot(a.x-last[0],a.y-last[1])-Math.hypot(b.x-last[0],b.y-last[1]));
  return candidates[0];
}

export function releaseDock(){
  document.documentElement.style.removeProperty('--roadmap-reserve');
  delete document.documentElement.dataset.roadmapDocked;
}

export function panelBox(panel,box,last) {
  const html=document.documentElement, w=panel.offsetWidth,h=panel.offsetHeight;
  const reserve=h+margin*2;
  if(html.hasAttribute('data-roadmap-docked'))style(html,'--roadmap-reserve',reserve+'px');
  const free=room(box,w,h,last);
  if(free)return free;
  style(html,'--roadmap-reserve',reserve+'px');html.dataset.roadmapDocked='';
  return new DOMRect(Math.max(0,Math.round((viewportWidth()-w)/2)),Math.max(margin,viewportHeight()-h-margin),w,h);
}
