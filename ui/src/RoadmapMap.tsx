import {roadmapMargin as pad} from './RoadmapRegion';
import {mountView} from './mount-rows';

type Point=[number,number,string,number?,number?];
// Map coordinates are independent of the product layout. Positions below are viewport pixels.
const nodes={
 home:[25,25,'总览',-9],profile:[102,25,'我的经历',-9],assistant:[186,25,'求职助理',-9],pool:[280,25,'岗位池',-9],
 roles:[75,52,'探索方向'],ai:[152,53,'AI 配置'],sources:[278,51,'来源管理',4,-11],matching:[278,79,'AI 智能匹配',4,-11],
 single:[288,110,'单次分析'],follow:[209,110,'我的岗位'],intent:[138,110,'关注',-9],draft:[65,110,'岗位简历',-9],
 resume:[28,75,'简历制作',-15],optimize:[38,156,'AI 优化',-9],apply:[118,156,'已投递',-9],exam:[201,156,'笔试/面试',-9],offer:[284,156,'录用',-9],
 library:[36,198,'简历管理'],auto:[118,198,'自动化'],calendar:[201,198,'日程'],mail:[284,198,'招聘邮箱']
} satisfies Record<string,Point>;
type NodeId=keyof typeof nodes;
const edges:[NodeId,NodeId,string,("branch"|"link")?][]=[
 ['home','profile','M32 25H95'],['profile','assistant','M109 25H179'],['assistant','pool','M193 25H273'],
 ['pool','matching','M287 25H295Q302 25 302 32V72Q302 79 295 79H285'],
 ['matching','follow','M274 85L216 108'],['follow','intent','M202 110H145'],['intent','draft','M131 110H72'],
 ['draft','optimize','M65 117L60 122Q57 125 52 125H17Q10 125 10 132V149Q10 156 17 156H31'],['optimize','apply','M45 156H111'],
 ['apply','exam','M125 156H194'],['exam','offer','M208 156H277'],['offer','mail','M284 163V191'],['mail','calendar','M277 198H208'],
 ['profile','roles','M96 29L80 48','branch'],['assistant','ai','M181 30L157 48','branch'],
 ['pool','sources','M280 32L278 44','branch'],['follow','single','M216 110H281','branch'],
 ['draft','resume','M58 110H38Q28 110 28 100V82','branch'],
 ['optimize','library','M36 163V191','branch'],['calendar','auto','M194 198H125','branch'],
 ['follow','profile','M207 103L198 85Q195 80 188 80H114Q102 80 102 68V32','link'],
 ['pool','auto','M286 21H311Q320 21 320 30V211Q320 221 310 221H90Q81 221 81 212V207Q81 198 90 198H111','link'],
 ['apply','calendar','M124 160L195 194','link'],
 ['exam','calendar','M201 163V191','link'],['exam','mail','M207 160L278 194','link']
];

type OpenNode=(id:NodeId)=>void;
type MapActions={openNode:OpenNode;closePreview:()=>void};
type Controls=HTMLElement & {layoutBox?:DOMRectReadOnly};
type Box=Pick<DOMRectReadOnly,'x'|'y'|'right'|'bottom'>;

function NodeButton({id,openNode}:{id:NodeId;openNode:OpenNode}){
  const [x,y,name,labelY=16,labelX=0]:Point=nodes[id];
  const width=Math.max(24,[...name].reduce((px,c)=>px+(c.charCodeAt(0)>255?11:6),10));
  const top=Math.min(-12,labelY-13),bottom=Math.max(12,labelY+5);
  const inline=id==='matching'||id==='sources';
  return <g data-node={id} transform={'translate('+x+' '+y+')'} role="button" tabIndex={0}
    aria-label={name} ref={button=>{
      if(!button)return;
      // The tutorial owns document-level keyboard capture. Keep native ordering.
      button.onclick=()=>openNode(id);
      button.onkeydown=event=>{
        if(!['Enter',' '].includes(event.key)||event.repeat)return;
        event.preventDefault();
        event.stopPropagation();
        openNode(id);
      };
    }}>
    <rect className="roadmap-node-hit" x={inline?labelX-width:Math.min(-12,labelX-width/2)}
      y={top} width={inline?width-labelX+10:width} height={bottom-top} rx={5} aria-hidden="true"/>
    <circle r={7} className="roadmap-node-pulse" aria-hidden="true"/>
    <circle r={5}/>
    <text x={labelX} y={labelY} textAnchor={inline?'end':'middle'}>{name}</text>
  </g>;
}

const legendLabels=[['node','当前'],['main','主线'],['branch','支线'],['link','联动']];
const colors=['future','passed','linked','emphasis'];

function RoadmapGraph({closePreview,openNode}:MapActions){
  return <>
    <button type="button" className="roadmap-preview-close" hidden
      ref={button=>{if(button)button.onclick=closePreview;}}>返回教程</button>
    <header className="roadmap-legend">
      {legendLabels.map(([id,label])=><span key={id} className={'legend-'+id}>{label}</span>)}
    </header>
    <svg className="roadmap-graph" viewBox="0 0 330 224" role="group" aria-label="求职路线图，可选择节点跳转">
      <defs>
        {colors.map(kind=><marker key={kind} id={'roadmap-arrow-'+kind} viewBox="0 0 6 6"
          refX={5} refY={3} markerWidth={4} markerHeight={4} orient="auto">
          <path d="M0 0L6 3L0 6z" className={'arrow-'+kind}/>
        </marker>)}
      </defs>
      {edges.map(([from,to,d,kind='main'])=><path key={from+'-'+to} d={d}
        className={'map-edge '+kind} data-edge={from+'-'+to} data-kind={kind} fill="none"/>)}
      {(Object.keys(nodes) as NodeId[]).map(id=><NodeButton key={id} id={id} openNode={openNode}/>)}
    </svg>
  </>;
}

function overlaps(a:Box,b:Box){return a.x<b.right+pad && a.right>b.x-pad && a.y<b.bottom+pad && a.bottom>b.y-pad}
function rect(x:number,y:number,w:number,h:number){return {x,y,right:x+w,bottom:y+h}}
function spotlightHole(box:DOMRectReadOnly){
 const a=Math.floor(box.left-7),b=Math.floor(box.top-7),c=Math.ceil(box.right+7),d=Math.ceil(box.bottom+7);
 return 'polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+a+'px '+b+'px,'+a+'px '+d+'px,'+c+'px '+d+'px,'+c+'px '+b+'px,'+a+'px '+b+'px)';
}
export function createRoadmapMap(saved:unknown,closePreview:()=>void,openNode:OpenNode,reducedSurfaceMotion:()=>boolean){
 const layer=document.createElement('div'),inner=document.createElement('div'),card=document.createElement('aside');
 layer.className='roadmap-layer';inner.className='roadmap-safe';card.className='roadmap-card';card.hidden=true;
 card.setAttribute('aria-label','求职路线图');inner.append(card);layer.append(inner);
 const unmount=mountView(card,<RoadmapGraph closePreview={closePreview} openNode={openNode}/>);
 const close=card.querySelector<HTMLButtonElement>('.roadmap-preview-close')!;
 const legend=card.querySelector<HTMLElement>('.legend-link')!;
 const dots=card.querySelectorAll<SVGGElement>('[data-node]');
 const paths=card.querySelectorAll<SVGPathElement>('[data-edge]');
 let previous=Array.isArray(saved)&&saved.length===2&&saved.every(Number.isFinite)?rect(saved[0],saved[1],330,250):null;
 let animation:Animation|undefined;
 let pulse:Animation|null;
 function stopPulse(){pulse?.cancel();pulse=null}
 function pulseActive(){
   stopPulse();
   if(card.hidden||reducedSurfaceMotion())return;
   const ring=card.querySelector('[data-state=active] .roadmap-node-pulse');
   if(ring)pulse=ring.animate([
     {opacity:.62,transform:'scale(1)'},{opacity:.26,transform:'scale(1.22)',offset:.6},{opacity:0,transform:'scale(1.44)'}
   ],{duration:1150,iterations:2,easing:'ease-out'});
 }
 function paint(visited:ReadonlySet<string>,links:ReadonlySet<string>,active:string,spotLinks:string[]=[]){
   card.dataset.active=active;
   legend.toggleAttribute('data-emphasis',spotLinks?.length>0);
   legend.textContent=spotLinks?.length?'本步联动':'联动';
   for(const g of dots){const id=g.dataset.node!;g.dataset.state=id===active?'active':visited.has(id)?'passed':'future';g.setAttribute('aria-current',id===active?'step':'false')}
   pulseActive();
   for(const edge of paths){
     const key=edge.dataset.edge!;
     const [a,b]=key.split('-');
     const state=edge.dataset.kind==='link'?(links.has(key)?'linked':'future'):((edge.dataset.kind==='branch'||visited.has(a))&&visited.has(b)?'passed':'future');
     const emphasized=spotLinks.includes(key);
     edge.dataset.state=state;edge.toggleAttribute('data-emphasis',emphasized);edge.setAttribute('marker-end','url(#roadmap-arrow-'+(emphasized?'emphasis':state)+')');
   }
 }
 function preview(open:boolean){
   animation?.cancel();
   layer.toggleAttribute('data-preview',open);close.hidden=!open;
   if(open){
     card.hidden=false;card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');
     close.focus({preventScroll:true});pulseActive();
   }else{
     stopPulse();card.hidden=true;card.removeAttribute('role');card.removeAttribute('aria-modal');
   }
 }
 function update(anchor:Element,controls:Controls,hiddenByUser:boolean){
   const mount=controls.closest('.roadmap-surface')!;
   if(layer.parentElement!==mount)mount.append(layer);
   if(layer.hasAttribute('data-preview'))return;
   if(hiddenByUser){animation?.cancel();stopPulse();card.hidden=true;delete controls.dataset.mapCollapsed;return}
   const a=anchor.getBoundingClientRect(),b=controls.layoutBox??controls.getBoundingClientRect();
   if(!b.width)return;
   layer.style.clipPath=spotlightHole(a);inner.style.clipPath=spotlightHole(b);
   const w=330,h=250,W=innerWidth,H=innerHeight;
   const safe=(p:Box)=>p.x>=pad&&p.y>=pad&&p.right<=W-pad&&p.bottom<=H-pad&&(!a.width||!overlaps(p,a))&&!overlaps(p,b);
   let chosen=previous&&safe(previous)?previous:null;
   if(!chosen){
     const right=W-pad-w,bottom=H-pad-h,mx=(W-w)/2,my=(H-h)/2;
     const xs=[right,pad,mx,a.right+pad,b.right+pad,a.left-w-pad,b.left-w-pad];
     const ys=[bottom,pad,my,a.bottom+pad,b.bottom+pad,a.top-h-pad,b.top-h-pad];
     for(const y of ys){for(const x of xs){const p=rect(Math.round(x),Math.round(y),w,h);if(safe(p)){chosen=p;break}}if(chosen)break}
   }
   if(!chosen){animation?.cancel();stopPulse();card.hidden=true;controls.dataset.mapCollapsed='true';return}
   delete controls.dataset.mapCollapsed;
   if(chosen===previous&&!card.hidden)return;
   const old=card.hidden?null:card.getBoundingClientRect();
   animation?.cancel();card.hidden=false;card.style.left=chosen.x+'px';card.style.top=chosen.y+'px';previous=chosen;
   if(!old)pulseActive();
   if(old && !reducedSurfaceMotion()){
     const dx=old.left-chosen.x,dy=old.top-chosen.y;
     if(Math.abs(dx)+Math.abs(dy)>1)animation=card.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'translate(0,0)'}],{duration:210,easing:'ease-out'});
   }
 }
 return {paint,update,preview,contains:(target:Node|null)=>card.contains(target),isNode:(target:Element)=>Boolean(target.closest?.('[data-node]')&&card.contains(target)),focusItems:()=>card.hidden?[]:[...(close.hidden?[]:[close]),...dots],position:()=>previous?[previous.x,previous.y]:null,destroy(){stopPulse();animation?.cancel();layer.remove();unmount()}};
}
