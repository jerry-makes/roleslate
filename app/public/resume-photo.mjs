// @ts-check
import {showReadPlaceholder} from './read-state.mjs';
import {removeSurface} from './surface-motion.mjs';
import {extractDocxImages} from './docx-text.mjs';
import {confirmAction} from './ui-surfaces.mjs';
import {createResumePortrait} from './appearance-page.mjs';

/** @param {Uint8Array} data */
function dimensions(data){
 const v=new DataView(data.buffer,data.byteOffset,data.byteLength);let w,h,type;
 if(data.length>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a){w=v.getUint32(16);h=v.getUint32(20);type='image/png';}
 else if(data[0]===255&&data[1]===216){type='image/jpeg';let i=2;while(i+4<data.length){if(data[i++]!==255)throw Error('photo_format');while(data[i]===255)i++;const marker=data[i++];if(marker===0xda||marker===0xd9)break;const size=v.getUint16(i);if(size<2||i+size>data.length)throw Error('photo_format');if([0xc0,0xc1,0xc2].includes(marker)){h=v.getUint16(i+3);w=v.getUint16(i+5);break;}i+=size;}}
 if(!w||!h)throw Error('photo_format');if(w*h>16_000_000||Math.max(w,h)>16000)throw Error('photo_size');return {w,h,type};
}
/** @param {Uint8Array} data */
export async function imageCanvas(data){
 const {type}=dimensions(data);const bitmap=await createImageBitmap(new Blob([/** @type {Uint8Array<ArrayBuffer>} */ (data)],{type}));
 try{if(bitmap.width*bitmap.height>16_000_000)throw Error('photo_size');const c=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).drawImage(bitmap,0,0,c.width,c.height);return c;}finally{bitmap.close();}
}
/** @param {HTMLCanvasElement} canvas @param {{x:number,y:number,w:number,h:number}} crop */
export function avatarData(canvas,crop){
 const {x,y,w,h}=crop;if(w<2||h<2)throw Error('photo_crop');
 const c=document.createElement('canvas'),scale=Math.min(1,512/Math.max(w,h));c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));const ctx=/** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(canvas,x,y,w,h,0,0,c.width,c.height);
 for(const quality of [.9,.8,.65,.5]){const value=c.toDataURL('image/jpeg',quality);if(value.length<266000)return value;}throw Error('photo_large');
}

export const openResumePhoto=createResumePortrait({
  extractDocxImages, imageCanvas, avatarData, showReadPlaceholder, confirmAction, removeSurface,
  loadPdf:()=>import('/pdfjs/pdf.mjs'),
});
