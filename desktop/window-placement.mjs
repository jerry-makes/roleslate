// @ts-check
import {join} from 'node:path';
import {atomicJson,readJson} from './settings.mjs';

/** @typedef {import('electron').Point} Point
 * @typedef {import('electron').Rectangle} Rectangle
 * @typedef {Pick<import('electron').Display, 'workArea'>} DisplayArea
 * @typedef {Point & Partial<import('electron').Size> & {maximized?:boolean}} SavedFrame
 */

/** @param {unknown} n */
const coordinate = n => typeof n === 'number' && Number.isInteger(n) && Math.abs(n) <= 100000;
/** @param {unknown} value @returns {value is Point} */
function point(value) {
  return !!value && typeof value === 'object' && 'x' in value && 'y' in value &&
    coordinate(value.x) && coordinate(value.y);
}

/** @param {unknown} n @returns {n is number} */
const dimension = n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= 100000;
/** @param {unknown} value */
function sizeOf(value) {
  if (!value || typeof value !== 'object' || !('width' in value) || !('height' in value)) return null;
  const {width,height} = value;
  return dimension(width) && dimension(height) ? {width,height} : null;
}

/** @param {unknown} bounds @returns {SavedFrame | null} */
function savedBounds(bounds) {
  if (!point(bounds)) return null;
  const size = sizeOf(bounds);
  const maximized = size && 'maximized' in bounds && bounds.maximized === true;
  return {x:bounds.x,y:bounds.y,...size,...(maximized ? {maximized:true} : {})};
}

/** @param {string} dir */
export async function windowPlacementStore(dir) {
  const file = join(dir,'window-placement-v1.json');
  const stored = await readJson(file,{}).catch(() => null);
  // Ignore the old manual positioning preference, but retain size and maximize.
  let last = savedBounds(stored && typeof stored === 'object' && 'last' in stored ? stored.last : null);
  let queue = Promise.resolve();
  /** @param {unknown} bounds */
  function record(bounds) {
    const next = savedBounds(bounds);
    if (!next) return queue;
    const work = queue.then(async () => {
      await atomicJson(file,{preference:{mode:'system'},last:next});
      last = next;
    });
    queue = work.catch(() => {});
    return work;
  }
  return {last:() => last,record};
}

// Electron reports work areas and window bounds in device-independent pixels.
export const initialWindowSize = Object.freeze({width:1480,height:960});
export const normalMinimum = {minWidth:1120,minHeight:720};
/** @param {number} available @param {number} preferred @param {number} floor @param {number} inset */
function limit(available,preferred,floor,inset) {
  return available >= preferred ? preferred : Math.min(available,Math.max(floor,available-inset));
}

/** @param {unknown} area */
export function windowMinimum(area) {
  const size = sizeOf(area);
  if (!size) return normalMinimum;
  return {
    minWidth:limit(size.width,normalMinimum.minWidth,390,32),
    minHeight:limit(size.height,normalMinimum.minHeight,600,24)
  };
}

/** @param {SavedFrame | null | undefined} last
 * @param {DisplayArea[] | undefined} displays
 * @param {DisplayArea | undefined} primary
 * @param {Rectangle} [frame]
 * @returns {{width?:never,x?:never,y?:never} | ((Point | {x?:never,y?:never}) & import('electron').Size & typeof normalMinimum)}
 */
export function startupBounds(last,displays,primary,frame){
  const areas=(displays??[]).map(d=>d.workArea).filter(a=>point(a)&&sizeOf(a));
  if(!areas.length)return {};
  // Older placement files contain coordinates only and used the 1280 × 900 default.
  const size=sizeOf(frame)??sizeOf(last)??(point(last)?{width:1280,height:900}:initialWindowSize);
  const containing=frame&&point(frame)&&areas.find(a=>frame.x>=a.x&&frame.x<a.x+a.width&&frame.y>=a.y&&frame.y<a.y+a.height);
  const area=containing||areas.find(a=>a.x===primary?.workArea?.x&&a.y===primary?.workArea?.y)||areas[0];
  const {minWidth,minHeight}=windowMinimum(area);
  const width=Math.min(Math.max(minWidth,size.width),area.width);
  const height=Math.min(Math.max(minHeight,size.height),area.height);
  const dimensions={width,height,minWidth,minHeight};
  if(!frame)return dimensions; // Let Windows choose the starting monitor and position.
  const dx=area.width-width,dy=area.height-height;
  let x=area.x+Math.round(dx/2),y=area.y+Math.round(dy/2);
  if(containing&&frame){
    x=Math.min(area.x+dx,frame.x);y=Math.min(area.y+dy,frame.y);
  }
  return {x,y,...dimensions};
}

/** @param {Rectangle} current @param {Rectangle | undefined} previous */
function unchangedArea(current,previous) {
  return previous && current.x === previous.x && current.y === previous.y &&
    current.width === previous.width && current.height === previous.height;
}

// Monitor changes must not leave a previous display's larger minimum in force.
/** @param {import('electron').BrowserWindow} win
 * @param {import('electron').Screen} screen
 */
export function followWorkArea(win,screen){
  /** @type {Rectangle | undefined} */
  let previousArea;
  /** @param {unknown} [moved] */
  function fit(moved=false){
    if(win.isDestroyed()||win.isMinimized())return;
    const bounds=win.getBounds(),display=screen.getDisplayMatching(bounds);
    const target=startupBounds(null,[display],display,bounds);
    if(!target.width || target.x === undefined || target.y === undefined)return;
    const area=display.workArea;
    // A resize can itself raise a moved event. On the same screen let Windows
    // handle ordinary dragging and snapping without reapplying rounded bounds.
    if(moved===true&&unchangedArea(area,previousArea))return;
    previousArea={...area};
    const [w,h]=win.getMinimumSize();
    if(w!==target.minWidth||h!==target.minHeight)win.setMinimumSize(target.minWidth,target.minHeight);
    if(win.isMaximized()||win.isFullScreen())return;
    // A fractional display scale can add a pixel to the reported outer frame.
    if(bounds.width<target.width||bounds.height<target.height||
       bounds.width>target.width+1||bounds.height>target.height+1)
      win.setBounds({x:target.x,y:target.y,width:target.width,height:target.height});
  }
  screen.on('display-added',fit);
  screen.on('display-removed',fit);
  screen.on('display-metrics-changed',fit);
  win.on('moved',()=>fit(true));
  win.on('restore',fit);
  win.on('unmaximize',fit);
  win.once('closed',()=>{
    screen.off('display-added',fit);
    screen.off('display-removed',fit);
    screen.off('display-metrics-changed',fit);
  });
  fit();
}
