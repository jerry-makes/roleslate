// @ts-check
/** @typedef {import('../document-read-contract').ReadPage} ReadPage */
/** @typedef {{signal?:AbortSignal;recognize?:(data:string,options:{signal?:AbortSignal})=>Promise<string>}} ReadOptions */
import {extractPdfText} from '/pdf.mjs';

/** @param {import('../document-read-contract').DocumentInput} bytes @param {ReadOptions} options */
export async function readResumePdf(bytes,{recognize,signal}={}) {
 const pdfjs=await import('/pdfjs/pdf.mjs');
 pdfjs.GlobalWorkerOptions.workerSrc='/pdfjs/pdf.worker.mjs';
 const {origin,hostname}=globalThis.location;
 const sameDevice=['127.0.0.1','localhost','[::1]'].includes(hostname);
 /** @type {ReadPage | false | undefined} */
 const ocrPage=sameDevice&&recognize?async(page,{signal:pageSignal})=>{
  pageSignal?.throwIfAborted();
  const original=page.getViewport({scale:1});
  if(!original.width||!original.height)throw Error('invalid_pdf_page_size');
  const viewport=page.getViewport({scale:Math.min(4,2200/Math.max(original.width,original.height))});
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
  const render=page.render({canvas,viewport,background:'white'});
  const abort=()=>render.cancel();pageSignal?.addEventListener('abort',abort,{once:true});
  try{
   await render.promise;
   pageSignal?.throwIfAborted();
   for (const quality of [.92,.76,.6,.46]){
    const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
    if(data?.length&&data.length<=960000)return await recognize(data,{signal:pageSignal});
   }
   throw Error('resume_pdf_ocr_page_too_large');
  }finally{
   pageSignal?.removeEventListener('abort',abort);
   canvas.width=canvas.height=1;
  }
 }:undefined;
 /** @type {number[]} */
 let unreadablePages=[];
 /** @type {number[]} */
 let ocrPages=[];
 const text=await extractPdfText(bytes,pdfjs,{
  cleanResume:true,signal,ocrPage,onUnreadablePages:pages=>{unreadablePages=pages;},onOcrPages:pages=>{ocrPages=pages;},
  pdfOptions:{cMapUrl:origin+'/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:origin+'/pdfjs/standard_fonts/',wasmUrl:origin+'/pdfjs/wasm/'},
 });
 return {text,unreadablePages,ocrPages};
}
