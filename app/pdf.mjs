// @ts-check
/** @typedef {import('./document-read-contract').PageItem} PageItem */
/** @typedef {import('./document-read-contract').Span} Span */
/** @typedef {import('./document-read-contract').PdfRuntime} PdfRuntime */
/** @typedef {import('./document-read-contract').DocumentInput} DocumentInput */
/** @typedef {import('./document-read-contract').ReadPdfOptions} ReadPdfOptions */
/** @param {PageItem[]} items */
function materialPageText(items) {
  const lines=[];
  let line='';
  for (const item of items) {
    if (typeof item.str!=='string') continue;
    line+=item.str;
    if (item.hasEOL) {lines.push(line.trimEnd());line='';}
  }
  if (line) lines.push(line.trimEnd());
  return lines.join('\n');
}
// Rebuild straightforward horizontal pages from their positions rather than paint order.
// Keep PDF.js's reading stream for layouts that are not safely expressible as one column.
/** @param {PageItem[]} items */
function positionedPageText(items) {
  const visible=/** @type {import('pdfjs-dist/types/src/display/api').TextItem[]} */(items.filter(item=>typeof item.str==='string'&&item.str.trim()));
  if(visible.length<2)return materialPageText(items);
  const spans=[];
  for(const {str,transform:t,width,height} of visible){
    if(!t||t.length<6||![...t,width,height].every(Number.isFinite)||Math.abs(t[1])>.05||Math.abs(t[2])>.05||t[0]<=0||t[3]<=0||width<=0)return materialPageText(items);
    spans.push({str,x:t[4],y:t[5],right:t[4]+width,size:height||t[3]});
  }
  spans.sort((a,b)=>b.y-a.y||a.x-b.x);
  /** @type {{y:number;size:number;parts:Span[]}[]} */
  const rows=[];
  for(const part of spans){
    let row=rows.at(-1);
    if(!row||Math.abs(row.y-part.y)>Math.min(row.size,part.size)*.3){row={y:part.y,size:part.size,parts:[]};rows.push(row);}
    row.parts.push(part);
  }
  const lines=[];
  for(const {y,size,parts} of rows){
    parts.sort((a,b)=>a.x-b.x);
    let text='',right=parts[0].x,wideBefore=false;
    for(const part of parts){
      const gap=part.x-right;
      // Two long side-by-side fragments, or overlapping fragments, are ambiguous.
      if(gap<-size*.6||(gap>Math.max(32,size*4)&&wideBefore&&part.right-part.x>size*9))return materialPageText(items);
      if(text&&!/\s$/.test(text)&&!/^\s/.test(part.str)&&gap>size*.18)text+=' ';
      text+=part.str;
      right=Math.max(right,part.right);wideBefore ||= part.right-part.x>size*9;
    }
    lines.push({text:text.trim(),y,size,x:parts[0].x,right});
  }
  // Staggered column baselines may not share a row. Recurring, separated
  // left edges with overlapping vertical spans are not a safe one-column page.
  const longLines=lines.filter(line=>line.right-line.x>=line.size*9).sort((a,b)=>a.x-b.x);
  /** @type {{x:number;top:number;bottom:number;count:number}[]} */
  const lanes=[];
  for(const line of longLines){
    let lane=lanes.at(-1);
    if(!lane||line.x-lane.x>line.size*2){lane={x:line.x,top:line.y,bottom:line.y,count:0};lanes.push(lane);}
    lane.top=Math.max(lane.top,line.y);lane.bottom=Math.min(lane.bottom,line.y);lane.count++;
  }
  const recurring=lanes.filter(lane=>lane.count>=2);
  if(recurring.some((a,i)=>i>0&&a.x-recurring[i-1].x>60&&Math.min(a.top,recurring[i-1].top)-Math.max(a.bottom,recurring[i-1].bottom)>12))return materialPageText(items);
  const bodyRight=lines.reduce((edge,line)=>line.right-line.x>=line.size*14?Math.max(edge,line.right):edge,-Infinity);
  const out=[];
  const boundary=/^(?:[•●▪·◆■◦\uF06C\uF0A7\uF0B7\uF075\uF0D8]|[-*]\s|\d{1,2}[.、)]\s*|(?:19|20)\d{2}\s*[年./-]|.{1,12}[：:]|教育背景$|项目经历$|实习经历$|工作经历$|组织经历$|校园经历$)/u;
  for(let i=0;i<lines.length;i++){
    const now=lines[i],prev=lines[i-1];
    const comparable=prev&&Math.abs(now.size-prev.size)<prev.size*.2&&now.x>=prev.x-prev.size*.45&&now.x<=prev.x+prev.size*1.6;
    const endsParagraph=prev&&/[。！？!?；;：:…）】」》.]$/u.test(prev.text);
    const wrap=comparable&&prev.y-now.y<=prev.size*1.65&&prev.right>=bodyRight-prev.size*2&&prev.right-prev.x>=prev.size*14&&Number.isFinite(bodyRight)&&!endsParagraph&&!boundary.test(now.text);
    if(wrap){
      const joined=/\p{Script=Han}$/u.test(prev.text)&&/^\p{Script=Han}/u.test(now.text)||/^[，。！？；：、）】]/u.test(now.text);
      out[out.length-1]+=(joined?'':' ')+now.text;
    }else{
      if(prev&&prev.y-now.y>Math.max(prev.size,now.size)*1.8)out.push('');
      out.push(now.text);
    }
  }
  return out.join('\n');
}
// Only clean the editable résumé import; generic PDF consumers keep their original text.
/** @param {string} text @param {{dropTrailingHeadings?:boolean}} options */
export function cleanResumeImportText(text,{dropTrailingHeadings=false}={}) {
  const title=/^(?:个人简历|求职简历|简历|R\s*[EÉ]\s*S\s*U\s*M\s*[EÉ])[:：]?$/iu;
  const heading=/^(?:个人信息|基本信息|教育背景|教育经历|项目经历|工作经历|实习经历|实习经验|组织经历|校园经历|社会实践|技能与工具|专业技能|获奖情况|证书与荣誉|自我评价)[:：]?$/u;
  const bullet=/^([\t ]*)[\uF06C\uF0A7\uF0B7\uF075\uF0D8][\t ]*/u;
  const lines=text.split('\n').filter(line=>!title.test(line.trim())).map(line=>line.trim().replace(bullet,'$1• ').replace(/[ \u00a0\u3000]{2,}/gu,' ').replace(/\t+/g,'\t'));
  // Some templates draw headings after all body text. Only drop a heading-only tail.
  let end=lines.length;
  while(end>0&&(!lines[end-1].trim()||heading.test(lines[end-1].trim())))end--;
  const tail=lines.slice(end).filter(line=>line.trim());
  if(dropTrailingHeadings&&end>0&&tail.length>1&&new Set(tail.map(line=>line.trim())).size>1)lines.length=end;
  return lines.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
const damagedText=/[\uFFFD\u0000\p{Co}]/gu;
/** @param {string} text */
const keyOf=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu,'');
/** @param {string} a @param {string} b */
function nearLine(a,b){
  if(Math.min(a.length,b.length)<8||a.length/b.length<.75||b.length/a.length<.75||a.length>300||b.length>300)return false;
  if(a.match(/\d+/g)?.join()!==b.match(/\d+/g)?.join())return false;
  /** @param {string} s */
  const bigrams=s=>new Set(Array.from({length:s.length-1},(_,i)=>s.slice(i,i+2)));
  const x=bigrams(a),y=bigrams(b);
  let matches=0;for(const gram of x)if(y.has(gram))matches++;
  return 2*matches/(x.size+y.size)>=.8;
}
/** @param {string} text @param {string} ocr */
function addScanText(text,ocr){
  if(!keyOf(text))return ocr;
  const lines=text.split('\n');
  const existing=lines.map((line,i)=>({i,key:line.match(damagedText)?'':keyOf(line)})).filter(row=>row.key);
  if(!existing.length)return ocr;
  const joined=existing.map(row=>row.key).join(''), seen=new Set();
  /** @type {Map<number,string[]>} */
  const inserts=new Map();
  let cursor=0, lastAnchor=-1;
  /** @type {string[]} */
  let staged=[];
  /** @param {number} index */
  function flush(index){
    if(!staged.length)return;
    inserts.set(index,[...(inserts.get(index)??[]),...staged]);staged=[];
  }
  for(const row of ocr.split(/\r?\n/u).map(s=>s.trim())){
    const key=keyOf(row);
    if(!key||seen.has(key))continue;
    const index=existing.findIndex(({key:local},i)=>i>=cursor&&(local===key||nearLine(key,local)));
    if(index>=0){
      // Slot recovered lines around recognizable neighboring native text.
      lastAnchor=existing[index].i;flush(lastAnchor);cursor=index+1;
      continue;
    }
    if(joined.includes(key)||existing.some(({key:local})=>nearLine(key,local)))continue;
    seen.add(key);staged.push(row);
  }
  flush(lastAnchor<0?lines.length:lastAnchor+1);
  if(!inserts.size)return text;
  const output=[];
  for(let i=0;i<=lines.length;i++){
    if(inserts.has(i)){
      if(output.length&&output.at(-1)!=='')output.push('');
      output.push(.../** @type {string[]} */(inserts.get(i)));
      if(i<lines.length&&lines[i])output.push('');
    }
    if(i<lines.length)output.push(lines[i]);
  }
  return output.join('\n');
}
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
const times=(a,b)=>[
  a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],
  a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3]
];
/** @param {import('pdfjs-dist').PDFPageProxy} page @param {PdfRuntime['OPS']} ops */
async function substantialImage(page,ops){
  if(!ops||!page.getOperatorList||!page.getViewport)return false;
  const {width,height}=page.getViewport({scale:1});
  const pageArea=width*height;
  if(!pageArea)return false;
  const {fnArray,argsArray}=await page.getOperatorList();
  /** @type {number[][]} */
  const stack=[];
  let matrix=[1,0,0,1],total=0;
  /** @param {ArrayLike<number>} transform @param {number} [count] */
  function qualifies(transform,count=1){
    const area=Math.abs(transform[0]*transform[3]-transform[1]*transform[2])/pageArea;
    if(area>=.18)return true;
    if(area>=.04)total+=area*count;
    return total>=.38;
  }
  for(let i=0;i<fnArray.length;i++){
    const code=fnArray[i], args=argsArray[i];
    if(code===ops.save||code===ops.paintFormXObjectBegin){
      stack.push(matrix);
      if(code===ops.paintFormXObjectBegin&&args?.[0]?.length===6)matrix=times(matrix,args[0]);
    }else if(code===ops.restore||code===ops.paintFormXObjectEnd)matrix=stack.pop()??matrix;
    else if(code===ops.transform&&args?.length===6)matrix=times(matrix,args);
    // A small embedded headshot is not a text layer.
    else if((code===ops.paintImageXObject||code===ops.paintInlineImageXObject)&&qualifies(matrix))return true;
    else if(code===ops.paintImageXObjectRepeat&&args?.[3]?.length&&qualifies(times(matrix,[args[1],0,0,args[2]]),args[3].length/2))return true;
    else if(code===ops.paintInlineImageXObjectGroup&&Array.isArray(args?.[1])&&args[1].some(/** @param {{transform?:number[]}} part */ part=>part.transform?.length===6&&qualifies(times(matrix,part.transform))))return true;
  }
  return false;
}
/** @param {DocumentInput} bytes @param {PdfRuntime} pdfjs @param {ReadPdfOptions} options */
export async function extractPdfText(bytes, pdfjs, {preserveLines=false, cleanResume=false, maxPages=Infinity, pdfOptions, ocrPage, onUnreadablePages, onOcrPages, signal} = {}) {
  signal?.throwIfAborted();
  const task = pdfjs.getDocument({ ...pdfOptions, data: new Uint8Array(bytes), isEvalSupported:false, enableXfa:false });
  /** @type {Promise<void>|undefined} */
  let destruction;
  const destroy=()=>destruction??=Promise.resolve().then(()=>task.destroy());
  const abort=()=>{void destroy().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  const unreadable=[],ocrPages=[];
  try {
    const document = await task.promise;
    const pages = [];
    for (let number = 1; number <= Math.min(maxPages,document.numPages); number++) {
      signal?.throwIfAborted();
      let page;
      try{page=await document.getPage(number);}
      catch(error){
        signal?.throwIfAborted();
        if(!cleanResume||!onUnreadablePages)throw error;
        unreadable.push(number);pages.push('');continue;
      }
      try {
        let text='',failed=false;
        try {
          const content = await page.getTextContent();
          text=cleanResume && !((page.rotate??0)%360) ? positionedPageText(content.items) : preserveLines || cleanResume ? materialPageText(content.items) : /** @type {PageItem[]} */(content.items).map(item=>item.str??'').join(' ');
        }catch(error){
          signal?.throwIfAborted();
          if(!cleanResume||!onUnreadablePages)throw error;
          failed=true;
        }
        if(cleanResume&&onUnreadablePages){
          const count=[...text.matchAll(damagedText)].length;
          const weak=failed||!keyOf(text)||count>=Math.max(1,Math.ceil(text.trim().length*.025));
          const needsOcr=weak||await substantialImage(page,pdfjs.OPS).catch(()=>false);
          signal?.throwIfAborted();
          if(needsOcr){
            let recovered=false;
            if(ocrPage&&ocrPages.length+unreadable.length<12){
              try{
                const scan=await ocrPage(page,{number,signal});
                signal?.throwIfAborted();
                if(typeof scan==='string'&&keyOf(scan)){
                  text=addScanText(text,scan);
                  ocrPages.push(number);recovered=true;
                }
              }catch{signal?.throwIfAborted();}
            }
            if(!recovered)unreadable.push(number);
          }
        }
        pages.push(text);
      }finally{page.cleanup?.();}
    }
    signal?.throwIfAborted();
    onUnreadablePages?.(unreadable);onOcrPages?.(ocrPages);
    const rawText=pages.join('\n\n');
    const text=cleanResume?cleanResumeImportText(rawText,{dropTrailingHeadings:true})||rawText:rawText;
    if(!text.trim())throw Error('no_extractable_text');
    return text;
  }finally{
    signal?.removeEventListener('abort',abort);
    await destroy();
  }
}
