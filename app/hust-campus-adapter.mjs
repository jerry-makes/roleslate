import {announcementLinks,publicNoticeLink} from './public-notice.mjs';
import { plainText, sourceDate, sourceHash } from './job-source.mjs';

export const HUST_SOURCE = Object.freeze({ id:'hust-campus', adapterId:'hust_campus', name:'华中科技大学就业信息网 · 校招公告',
  sourceUrl:'https://job.hust.edu.cn/searchJob_1.do?fbsj=&type=2', sourceType:'html' });
const origin = 'https://job.hust.edu.cn';
// Bounded recent pages, not a whole-site crawler. No login, cookies or attachments.
export const HUST_LIMITS = Object.freeze({pages:3,details:24, jobs:300, intervalMs:1000, runMs:100000});
export function parseHustListing(html) {
  const rows = [];
  for (const row of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const link = row[1].match(/<a\b[^>]*href\s*=\s*["'](\/zpinfo1\/(\d+)\.htm)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (link) rows.push({ id:link[2], title:plainText(link[3]), sourceUrl:origin+link[1], publishedAt:sourceDate(row[1].match(/\[(\d{4}-\d{2}-\d{2})\]/)?.[1]) });
  }
  if (!rows.length) throw Error('discovery_source_structure_changed');
  return [...new Map(rows.map(row => [row.id,row])).values()];
}
// Only scope the known article container; navigation/footer are never job facts.
export function articleBody(html) {
  const start = /<div\b[^>]*id=["']vsb_content_[^"']+["'][^>]*>/i.exec(html);
  if (!start) throw Error('discovery_source_structure_changed');
  const content = start.index + start[0].length; let depth=1;
  for (const tag of html.slice(content).matchAll(/<\/?div\b[^>]*>/gi)) {
    depth += /^<\//.test(tag[0]) ? -1 : 1;
    if (!depth) return html.slice(content,content+tag.index);
  }
  throw Error('discovery_source_structure_changed');
}
export function parseHustDetail(html, listing) {
  const heading=plainText(html.match(/<h4\b[^>]*class=["'][^"']*\btit\b[^"']*["'][^>]*>([\s\S]*?)<\/h4>/i)?.[1]);
  if (!heading || heading !== listing.title) throw Error('discovery_source_identity_mismatch');
  const body=articleBody(html), rawContent=plainText(body);
  if (!rawContent || rawContent.length>90000) throw Error('discovery_source_structure_changed');
  // The site's recruitment category also contains non-campus notices. Do not
  // turn a public-sector/experienced hire into 校招 just because of this source.
  if(!/校园招聘|校招|20\d{2}届|应届(?:毕业)?生/.test(heading+'\n'+rawContent))return [];
  // Preserve announcement署名; never guess legal entity from a marketing slogan.
  const company=heading.replace(/\s*\d{4}(?:届|年|年度)?[\s\S]*(?:招聘|校招)[\s\S]*$/, '').trim();
  if (!/(?:公司|集团|银行|研究院|大学|股份)(?:华中分公司)?$/.test(company)) return [];
  const publishedAt=sourceDate(html.match(/发布时间[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1]) ?? listing.publishedAt;
  const jobs=new Map(),links=announcementLinks(body,listing.sourceUrl,{recruitmentTitle:heading});
  const provenance=[rawContent,...links.articles,...links.applications].join('\n');
  const announcementContext=plainText(body.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi,''));
  if(announcementContext.length>45000)throw Error('discovery_source_structure_changed');
  const commonLocation=plainText(body).match(/(?:工作地点[：:]|招聘岗位[（(]base)\s*([^\n。；（）()]{1,60})/)?.[1]?.trim() ?? '';
  for (const table of body.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows=[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row => ({
      html:row[1], cells:[...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell=>plainText(cell[1])) }));
    const headerIndex=rows.findIndex(row=>row.cells.some(cell=>['岗位','职位','需求岗位','招聘岗位'].includes(cell.replace(/\s/g,''))));
    if (headerIndex<0) continue;
    const headers=rows[headerIndex].cells.map(cell=>cell.replace(/\s/g,''));
    const index=names=>headers.findIndex(name=>names.includes(name));
    const titleIndex=index(['岗位','职位','需求岗位','招聘岗位']);
    for (const row of rows.slice(headerIndex+1)) {
      // Merged/nested table cells cannot safely identify a role; skip, do not repair.
      if (row.cells.length!==headers.length || /(?:rowspan|colspan)\s*=\s*["']?[2-9]/i.test(row.html)) continue;
      const title=row.cells[titleIndex];
      if (!title || title.length>180 || title==='合计' || headers.includes(title.replace(/\s/g,''))) continue;
      const value=names=>row.cells[index(names)] ?? '';
      const location=value(['工作城市','工作地点','地点'])||commonLocation;
      const code=value(['岗位代码','职位代码','岗位编号','职位编号']);
      const id=listing.id+':'+sourceHash(title).slice(0,24);
      const group=jobs.get(id)??[];jobs.set(id,group);
      const applicationIndex=index(['报名链接','投递链接','申请链接','报名入口','投递入口']);
      const cells=[...row.html.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)];
      const href=applicationIndex>=0?cells[applicationIndex]?.[1].match(/\bhref=["']([^"']+)["']/i)?.[1]:null;
      const applyUrl=href&&publicNoticeLink(href,listing.sourceUrl);
      const description=headers.map((header,i)=>`${header}：${row.cells[i]}`).join('\n');
      if (description.length>50000) continue;
      group.push({code,title,company,location,
        education:value(['学历','最低学历','需求学历']), employmentType:'校招', description:applyUrl?description+'\n'+applyUrl:description,
        // Full announcement retained for user verification, not promoted to per-role requirements.
        rawContent:provenance, requirements:announcementContext, sourceName:HUST_SOURCE.name, sourceUrl:listing.sourceUrl,
        publishedAt, parserStatus:'structured', detailState:'detail_complete', recruitmentStatus:'unknown'});
    }
  }
  const result=[];
  for(const [id,group] of jobs){
    const keys=group.map(row=>row.code||row.location);
    for(const [i,{code,...job}] of group.entries()){
      if(group.length>1&&(!keys[i]||keys.indexOf(keys[i])!==keys.lastIndexOf(keys[i])))continue;
      result.push({...job,externalId:group.length===1?id:id+':'+sourceHash(keys[i]).slice(0,16)});
    }
  }
  return result;
}
export function createHustCampusAdapter({ limits=HUST_LIMITS }={}) {
  return {adapterId:HUST_SOURCE.adapterId, sourceType:'html', parser:'HTML', fixtureOnly:false,
    canHandle:url=>url===HUST_SOURCE.sourceUrl,validateSource:url=>{if(url!==HUST_SOURCE.sourceUrl)throw Error('invalid_discovery_source');},
    normalizeCandidate:row=>row,
    async discover(source,{fetch,signal,onBatch,previous,now=Date.now}) {
      if(source.sourceUrl!==HUST_SOURCE.sourceUrl)throw Error('invalid_discovery_source');
      const candidates=[],seen=new Set(),items=[],announcements=[];let pages=0,url=source.sourceUrl,failed=0,failureReason=null;
      for(let page=1;page<=(limits.pages??1)&&url;page++){
        const listing=await fetch(url);if(listing.url!==url)throw Error('discovery_source_identity_mismatch');pages++;
        const fresh=parseHustListing(listing.text).filter(row=>!seen.has(row.id));
        for(const row of fresh){seen.add(row.id);candidates.push(row);}if(!fresh.length)break;
        const next='searchJob_'+(page+1)+'.do?fbsj=&type=2';
        url=listing.text.includes(next)?origin+'/'+next:null;
      }
      const oldNotices=new Map((previous?.announcements??[]).map(row=>[row.id,row]));
      const entries={},oldEntries=previous?.diagnostics?.articleCache??{},stamp=now();let detailRequests=0;
      for(const candidate of candidates.slice(0,limits.details)) {
        signal?.throwIfAborted();
        const prior=oldNotices.get(candidate.id),old=oldEntries[candidate.id],same=prior&&prior.title===candidate.title&&prior.publishedAt===candidate.publishedAt&&prior.sourceUrl===candidate.sourceUrl;
        if(same&&old&&stamp>=old.checked&&stamp-old.checked<3600000){announcements.push(prior);entries[candidate.id]=old;continue;}
        try {detailRequests++;const detail=await fetch(candidate.sourceUrl,same?old??{}:{});if(detail.url!==candidate.sourceUrl)throw Error('discovery_source_identity_mismatch');
          if(detail.status===304){if(!same||!old)throw Error('discovery_source_structure_changed');announcements.push(prior);entries[candidate.id]={...old,checked:stamp};continue;}
          const roles=parseHustDetail(detail.text,candidate);
          entries[candidate.id]={checked:stamp,url:detail.url,etag:detail.headers?.etag??null,lastModified:detail.headers?.lastModified??null};
          announcements.push({...candidate,extractedRoles:roles.length,...announcementLinks(articleBody(detail.text),candidate.sourceUrl,{recruitmentTitle:candidate.title}),content:plainText(articleBody(detail.text)).slice(0,12000)});
          if(onBatch&&roles.length){
            const size=Math.max(1,Math.min(500,limits.jobs??HUST_LIMITS.jobs));
            for(let i=0;i<roles.length;i+=size)await onBatch({items:roles.slice(i,i+size),announcements:[...announcements],diagnostics:{pagination:'partial',pages,listed:candidates.length,failed,failureReason}});
          }else items.push(...roles);
        }
        catch(error){if(prior&&!announcements.includes(prior))announcements.push(prior);if(signal?.aborted||error.httpStatus===429||error.message==='source_access_required')throw error;failed++;failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';}
      }
      for(const prior of oldNotices.values())if(!announcements.some(row=>row.id===prior.id))announcements.push(prior);
      return {items:onBatch?[]:items,announcements,diagnostics:{pagination:'partial',pages,listed:candidates.length,announcements:announcements.length,roles:announcements.reduce((n,row)=>n+row.extractedRoles,0),details:detailRequests,articleCache:entries,failed,failureReason,
        coverage:'最多三页列表、二十四篇公告；仅提取明确岗位表',access:'公开校招公告，未证实开放API或批量许可'}};
    }};
}
