import {currentPresentation,savePresentation} from './presentation-settings.mjs';
import {settingsButton,settingsEntry,settingsRow,revealSetting,settingsSwitchRow} from './settings-layout.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {afterSurfaceExit} from './surface-motion.mjs';

const colors=[
 ['purple','紫色','#6351A3'],['blue','蓝色','#2456A8'],['teal','青绿色','#14665D'],
 ['#397a48','草木绿'],['#8c732a','琥珀色'],['#b76531','橙色'],['#ad4754','珊瑚红'],
 ['#a24777','玫瑰色'],['#69449b','鸢尾紫'],['#47697e','蓝灰色']
];
function element(parent,tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;parent.append(n);return n;}
function group(root,title){const panel=element(root,'section','appearance-group');if(title)element(panel,'h3','appearance-group-title',title);return panel;}
function toggle(parent,label,run){const b=settingsButton(parent,'',run);b.className='switch';b.role='switch';b.setAttribute('aria-label',label);return b;}
function checked(b,on){b.setAttribute('aria-checked',String(on));b.classList.toggle('on',on);}
function pickerHex(value){
 const digits=value.trim().replace(/^#/,'');
 if(!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(digits))return null;
 return '#'+(digits.length===3?[...digits].map(d=>d+d).join(''):digits).toLowerCase();
}
function hsv(hex){
 const [r,g,b]=hex.match(/\w\w/g).map(s=>parseInt(s,16)/255);
 const v=Math.max(r,g,b),d=v-Math.min(r,g,b);
 const h=!d?0:v===r?(g-b)/d:v===g?(b-r)/d+2:(r-g)/d+4;
 return {h:(h*60+360)%360,s:v?d/v:0,v};
}
function hexOf({h,s,v}){
 const k=n=>(n+h/60)%6;
 return '#'+[5,3,1].map(n=>Math.round(255*v*(1-s*Math.max(0,Math.min(k(n),4-k(n),1)))).toString(16).padStart(2,'0')).join('');
}
function colorPicker(parent,initial,save,close){
 const form=element(parent,'form','appearance-picker');
 const work=element(form,'div','picker-work');
 const plane=element(work,'div','picker-plane');plane.tabIndex=0;plane.role='group';plane.setAttribute('aria-label','饱和度与亮度');const cursor=element(plane,'span','picker-cursor');
 const hue=element(work,'input','picker-hue');hue.type='range';hue.min=0;hue.max=360;hue.setAttribute('aria-label','色相');
 const controls=element(form,'div','picker-controls');const sample=element(controls,'span','picker-sample');
 const label=element(controls,'label',null,'HEX'),code=element(label,'input');code.required=true;code.spellcheck=false;
 const cancel=settingsButton(controls,'取消',close),apply=settingsButton(controls,'确定',null,true);apply.type='submit';const footer=element(form,'div','picker-footer');footer.append(cancel,apply);controls.append(sample);form.prepend(controls);
 let selected=hsv(initial);
 function paint(setCode=true){
   const hex=hexOf(selected);if(setCode)code.value=hex.toUpperCase();
   sample.style.backgroundColor=hex;plane.style.setProperty('--hue',String(selected.h));
   cursor.style.left=selected.s*100+'%';cursor.style.top=(1-selected.v)*100+'%';hue.value=String(selected.h);
   apply.disabled=!pickerHex(code.value);code.setAttribute('aria-invalid',String(apply.disabled));
 }
 code.oninput=()=>{const hex=pickerHex(code.value);if(hex)selected=hsv(hex);paint(false);};
 hue.oninput=()=>{selected.h=hue.valueAsNumber;paint();};
 function pick(e){const b=plane.getBoundingClientRect(),unit=n=>Math.max(0,Math.min(1,n));selected.s=unit((e.clientX-b.left)/b.width);selected.v=1-unit((e.clientY-b.top)/b.height);paint();}
 plane.onpointerdown=e=>{if(e.button!==0)return;plane.setPointerCapture(e.pointerId);pick(e);};
 plane.onpointermove=e=>{if(plane.hasPointerCapture(e.pointerId))pick(e);};
 plane.onkeydown=e=>{const d=({ArrowLeft:['s',-.01],ArrowRight:['s',.01],ArrowDown:['v',-.01],ArrowUp:['v',.01]})[e.key];if(d){e.preventDefault();selected[d[0]]=Math.max(0,Math.min(1,selected[d[0]]+d[1]));paint();}};
 form.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}};
 form.onsubmit=e=>{e.preventDefault();const hex=pickerHex(code.value);if(hex){save(hex);close();}};
 paint();code.focus({preventScroll:true});
}
export function renderAppearance(root){
 root.classList.add('settings-reference-body');
 const theme=group(root,'显示模式'),modeList=element(theme,'div','appearance-modes');
 const modeControls=new Map();
 const update=patch=>void savePresentation(patch).catch(()=>showResultToast('外观未保存，请重试。',{error:true}));
 for(const [id,label] of [['system','系统'],['light','浅色'],['dark','深色']]){
   modeControls.set(id,settingsButton(modeList,label,()=>update({colorMode:id})));
 }
 const disclosure=settingsEntry(theme,'主题色','accent',()=>{
   const open=disclosure.getAttribute('aria-expanded')!=='true';if(!open)hidePicker(false);revealSetting(disclosure,detail,open);
 });
 disclosure.classList.add('appearance-disclosure');disclosure.setAttribute('aria-expanded','true');disclosure.setAttribute('aria-controls','theme-color-options');
 const summary=document.createElement('span');summary.className='appearance-summary';disclosure.lastChild.before(summary);
 const detail=element(theme,'div','appearance-color-options');detail.id='theme-color-options';
 const defaultRow=settingsRow(detail,'使用默认主题色'),def=toggle(defaultRow,'使用默认主题色',()=>{hidePicker(false);update({defaultAccent:!isDefault()});});
 settingsSwitchRow(def);
 const swatches=element(detail,'div','appearance-swatches'),choices=new Map();
 for(const [id,name,hex=id] of colors){
   const item=element(swatches,'div','settings-paint-item'),b=settingsButton(item,'',()=>{hidePicker(false);update({accent:id,defaultAccent:false});});
   b.className='appearance-swatch';b.setAttribute('aria-label',name);b.title=name;b.style.setProperty('--swatch',hex);
   element(b,'span',null,'✓').setAttribute('aria-hidden','true');choices.set(id,b);element(item,'span','settings-paint-name',name);
 }
 const customItem=element(swatches,'div','settings-paint-item');
 let pickerVersion=0;
 const custom=settingsButton(customItem,'自定义',()=>{
   if(picker.open){hidePicker(true);return;}
   pickerVersion++;picker.replaceChildren();
   const active=currentPresentation().accent,entry=colors.find(([id])=>id===active);
   const hex=entry?(entry[2]??entry[0]):/^#[\da-f]{6}$/i.test(active)?active:colors[0][2];
   picker.showModal();colorPicker(picker,isDefault()?'#6351a3':hex,h=>update({accent:h,defaultAccent:false}),()=>hidePicker(true));
 });
 custom.setAttribute('aria-haspopup','dialog');custom.setAttribute('aria-controls','custom-theme-picker');
 custom.className='appearance-custom';custom.setAttribute('aria-label','自定义');element(customItem,'span','settings-paint-name','自定义');
 const picker=element(detail,'dialog');picker.id='custom-theme-picker';picker.setAttribute('aria-label','自定义主题色');
 picker.addEventListener('cancel',event=>{event.preventDefault();hidePicker(true);});
 let outside=false;const beyond=e=>{const r=picker.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
 picker.onpointerdown=e=>{outside=e.target===picker&&beyond(e);};picker.onclick=e=>{if(outside&&e.target===picker&&beyond(e))hidePicker(true);outside=false;};
 root.closest('.settings-detail')?.addEventListener('settings-leave',()=>hidePicker(false));
 function hidePicker(focus){
   if(!picker.open)return;
   const version=++pickerVersion;
   picker.close();
   if(focus&&custom.getClientRects().length)custom.focus({preventScroll:true});
   afterSurfaceExit(picker,()=>{if(!picker.open&&version===pickerVersion)picker.replaceChildren();});
 }
 const interaction=group(root,'鼠标指针');
 const pointerList=element(interaction,'div','appearance-modes pointer-modes');
 pointerList.setAttribute('role','group');
 pointerList.setAttribute('aria-label','鼠标指针');
 const pointerControls=new Map();
 for(const [id,label] of [['theme','主题指针'],['system','系统默认']]){
   pointerControls.set(id,settingsButton(pointerList,label,()=>update({pointerMode:id})));
 }
 const motion=toggle(settingsRow(interaction,'减少动态效果',null,'motion'),'减少动态效果',()=>update({reduceMotion:!currentPresentation().reduceMotion}));
 settingsSwitchRow(motion);
 function isDefault(){const p=currentPresentation();return p.defaultAccent??(!p.accent||p.accent==='purple');}
 function paint(){
   const p=currentPresentation(),id=isDefault()?'purple':p.accent||'purple',entry=colors.find(c=>c[0]===id);
   for(const [key,b] of modeControls)b.setAttribute('aria-pressed',String(key===(p.colorMode||'light')));
   for(const [key,b] of pointerControls)b.setAttribute('aria-pressed',String(key===(p.pointerMode==='system'?'system':'theme')));
   checked(def,isDefault());checked(motion,!!p.reduceMotion);
   summary.textContent=isDefault()?'默认紫色':entry?.[1]||id.toUpperCase();
   for(const [key,b] of choices)b.setAttribute('aria-pressed',String(key===id));
   custom.setAttribute('aria-pressed',String(!entry));custom.textContent=entry?'◉':'✓';custom.style.setProperty('--swatch',entry?'var(--subtle)':id);
   if(!entry&&/^#[0-9a-f]{6}$/i.test(id)){
     const channel=index=>{const v=parseInt(id.slice(index,index+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
     custom.style.setProperty('--paint-ink',.2126*channel(1)+.7152*channel(3)+.0722*channel(5)>.179?'#171717':'white');
   }
 }
 paint();document.addEventListener('presentation-change',paint);addEventListener('pagehide',()=>document.removeEventListener('presentation-change',paint),{once:true});
}
