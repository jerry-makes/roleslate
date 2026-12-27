// @ts-check
/** @param {string} text */
export function hasPairReference(text){
 const source=text.normalize('NFKC').toUpperCase();
 return source.includes('组')&&source.includes('A')&&source.includes('B');
}
/** @param {string} text */
export function numberedRequest(text){
  const q=text.normalize('NFKC').replace(/第([一二三四五六七八九十])组/g,(_,n)=>'第'+quantities[n]+'组').replace(/\s+/g,'').replace(/^(?:请|麻烦)?(?:帮我)?/,'').replace(/[。！!]$/,'').toUpperCase();
  const merge=q.match(/^(?:把|将)?第?([1-9]\d*)组的?([AB])(?:合并到|合并至|并入|补充到)([AB])$/);
  if(merge&&merge[2]!==merge[3])return [+merge[1],merge[3],'merge_experiences'];
  const pair=q.match(/^合并第?([1-9]\d*)组(?:经历)?[,、]?保留([AB])(?:[,、]?(?:互相补充|补充信息|保留全部事实))?$/);
  if(pair)return [+pair[1],pair[2],'merge_experiences'];
  const remove=q.match(/^(?:删除|删掉)第?([1-9]\d*)组的?([AB])(?:[,、]?保留([AB]))?$/);
  if(remove&&remove[2]!==remove[3])return [+remove[1],remove[2]==='A'?'B':'A','remove_duplicate_experience'];
}
/** @param {unknown} _context @param {string} text */
export function duplicateCleanupIntent(_context,text){
  if(numberedRequest(text))return true;
 // A pair of explicit review references may describe a direction rather
 // than another local report. Leave interpretation to the normal chat path.
 if(hasPairReference(text))return false;
  // Entries are the target in a review. A fact inside an entry can instead
  // describe deduplicating records, combining tables or comparing totals.
  // Recruiting terms may contain 项目 or 实习 as part of a job title.
  // Grouping those positions is not a request to edit experience records.
  if(!/(?:经历|履历|经验|我的项目|我的实习|^查重$)/u.test(text)&&
    /岗位|职位|招聘|职缺|项目组|按公司|项目(?:助理|经理|专员|主管|总监|工程师)/u.test(text))return false;
  const review=/查重|(?:经历|实习|项目)(?:里面|里|中|之间|是否|到底|一共|有|多少|几|条|段|个|存在|了|是|的|[，,。？?\s]){0,14}(?:重复|相似|雷同)(?=的?(?:[，,。？?\s]|$|情况|条目|记录|经历))|(?:重复|相似|雷同)的?(?:项目|实习|经历)|(?:合并|整合|删除)(?:这|那|两|个|条|段|份|项目|实习|重复|的){0,8}经历|第\s*\d+\s*组/iu.test(text);
  // In a comparison a negative editing instruction is a constraint, not
  // a request for a duplicate report. Keep explicit reviews on the local path.
  const remaining=text.replace(/(?:不要|不用|不许|别|禁止|无需|不做|不要做)(?:进行|帮我|再)?(?:合并|整合|删除|去重)/gu,'');
  if(remaining!==text&&/比较|对照|对比|分别|各自|分组|列出|区分|提取/u.test(remaining)&&
     !/查重|去重|(?:有无|有没有|是否|哪些|检查|核对|找出|列出|列举|列一下|筛选|看看).{0,14}(?:重复|相似|雷同)|第\s*[\d一二三四五六七八九十]+\s*组/u.test(remaining))return false;
  if(!review&&/(?:算式|合计|计算|求和|统计|几份|多少|[数总]量|用了什么|使用什么|工作量)/u.test(text))return false;
  return /(?:经历查重|^查重$|(?:经历|实习|项目).{0,12}查重|(?:查重|重复|相似|雷同|去重).{0,10}(?:经历|项目|经验|实习|资料)|(?:经历|项目|经验|实习).{0,24}(?:重复|相似|雷同|去重|合并|整合|互相补充)|(?:合并|整合|合为一条).{0,24}(?:经历|实习|项目)|第\s*\d+\s*组的?\s*[AB]\s*(?:合并|并入|补充到)|(?:合并|删除|删掉|保留)第?\s*\d+\s*组|^(?:查看|核对)第?\s*\d+\s*组[。！!]?$)/iu.test(text)
    && !/(?:重复岗位|岗位查重|简历排版|合并[^\n]{0,4}简历)/u.test(text);
}

/** @type {Record<string,number>} */
const quantities={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
const bulletCount=/(\d{1,2}|[一二两三四五六七八九十])\s*(?:条|点)\s*(?:简历|履历)(?:里|中)?(?:的)?\s*(?:要点|描述|表述|条目)/gu;
/** @param {string} text */
export function requestedResumeBullets(text){
 const clean=String(text??'').normalize('NFKC');
 const found=[...clean.matchAll(bulletCount)].filter(m=>!/(?:至少|最少|不低于|至多|最多|不超过|大约|约|不要|不用|无需|[-–—~～至到])\s*$/u.test(clean.slice(Math.max(0,m.index-12),m.index)));
 const numbers=new Set(found.map(m=>quantities[m[1]]??Number(m[1])));
 const [count]=numbers;
 return numbers.size===1&&Number.isInteger(count)&&count>=1&&count<=10?count:null;
}

export const questionFormat=/问答|面试题|面试问题|一问一答|模拟面试文档/;
/** @param {string} q */
export const modify=q=>/^(?:把|将|请把|请将|修改|调整|改写|重写|只改)/.test(q)&&/改为|改成|改写|修改|换成|转换|重写|只改|改一下|调整.{0,10}(?:章节|段|部分)/.test(q);

// A source fact may describe having organized reports or written help documents;
// an explicit request to produce/export a separate file still takes precedence.
const explicitFileDirective=/(?:总结|整理|写|做|汇总|转换|改|改写)(?:成|为)[^。；\n]{0,20}(?:文档|文件|HTML|Word|PDF)|(?:生成|制作|创建|导出|保存|提供|交付|输出|给我)[^。；\n]{0,12}(?:一份|一个|一套|为|成)[^。；\n]{0,15}(?:文档|文件|HTML|Word|PDF)|(?:生成|创建|制作|导出|保存|提供|交付|输出)\s*(?:文档|文件|HTML|Word|PDF)/iu;
/** @param {string} q */
export function documentIntent(q,hasDocument=false){
 const wanted=q.replace(/(?:不要|不用|无需|别)(?:再|直接|给我|在聊天中|贴出|贴|发|给|显示|展示|输出|提供|返回|写|HTML|网页|\s)*(?:源码|源代码|代码)/gi,'');
 if(/源码|源代码|source\s+code|(?:HTML|网页)\s*代码/i.test(wanted)||/(?:不要|不用|无需).{0,6}(?:生成|制作).{0,6}(?:文档|文件)/i.test(q)||q.split(/[，,。；;\n]/u).some(part=>/(?:不要|不用|无需)/.test(part)&&explicitFileDirective.test(part)))return false;
 if(explicitFileDirective.test(wanted))return true;
 if(requestedResumeBullets(q))return false;
 if(hasDocument&&modify(q)&&/章节|段|表格|文档|部分|问答|本周行动/.test(q))return true;
 if(questionFormat.test(q)&&/给我|帮我出|请出|出题|列.{0,4}[道个组]|以.{0,4}问答|用.{0,4}问答|附.{0,2}答案|并给.{0,2}答案/.test(q))return true;
 if(hasDocument&&/再(?:找|查)|刚才|那个|这份|上次/.test(q)&&/重新生成|再生成|然后生成/.test(q))return true;
 return /整理|生成|总结|写成|做成|汇总|列出|出一|准备|制作|导出|(?:做|给|来|写|出|输出)(?:我)?一[份个套版]/.test(q)&&(/文档|文件|行动计划|\bHTML\b/i.test(q)||questionFormat.test(q));
}
