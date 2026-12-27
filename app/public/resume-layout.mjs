// @ts-check
/** @typedef {import('../../ui/src/resume-paper-contract').PaperDocument} PaperDocument */
/** @typedef {import('../../ui/src/resume-paper-contract').PaperBasics} PaperBasics */
/** @typedef {import('../../ui/src/resume-paper-contract').PaperOptions} PaperOptions */
/** @typedef {import('../../ui/src/resume-paper-contract').PaperDetail} PaperDetail */
/** @typedef {import('../../ui/src/resume-paper-contract').PaperColumn} PaperColumn */
/** @typedef {import('../../ui/src/resume-paper-contract').ContactPair} ContactPair */
/** @typedef {import('../../ui/src/resume-paper-contract').SkillCell} SkillCell */
/** @typedef {import('../../ui/src/resume-paper-contract').PaperEntry} PaperEntry */
import {RESUME_EXPERIENCE_KINDS as experienceKinds} from './resume-experience-source.mjs';
import {personalLocationLabel} from './profile-fields.mjs';
import {isResumePlaceholder} from './resume-avatar.mjs';
export const TEMPLATES=[['standard','标准'],['outline','轮廓'],['arc','弧线'],['badge','徽章']];
export const LAYOUTS=[['template','随模板'],['classic','经典单栏'],['focus','岗位重点'],['columns','清晰双栏']];
export const FONTS=[['default','默认'],['hei','黑体'],['song','宋体']];
export const DENSITIES=[['standard','标准'],['compact','紧凑'],['relaxed','舒展']];
export const MARGINS=[['standard','标准'],['narrow','窄'],['wide','宽']];
export const OPTIONAL_STYLE_CHOICES={layout:LAYOUTS,font:FONTS,density:DENSITIES,pageMargin:MARGINS};
export const COLORS={black:'#20252b',red:'#9f2936',green:'#246347',gray:'#606974'};
export const EDITOR_COLORS={black:'#20344e',red:'#963b4b',green:'#27614f',gray:'#56616f'};
export const SECTIONS=['education','work','project','campus','other','skills','certificates','summary'];
export const SECTION_LABELS={education:'教育经历',work:'实习与工作',project:'项目经历',campus:'校园与组织',other:'其他经历',skills:'技能与工具',certificates:'证书与荣誉',summary:'个人优势'};
export const DATE_FORMATS=[['dot','YYYY.MM'],['hyphen','YYYY-MM'],['zh','YYYY年MM月']];
/** @param {unknown} value */
export function resumeDate(value,format='original'){
  const text=String(value??'');if(format==='original')return text;
  const match=text.trim().match(/^(\d{4})[-/.年](\d{1,2})月?$/);
  if(!match||+match[2]<1||+match[2]>12)return text;
  const year=match[1],month=match[2].padStart(2,'0');
  return format==='dot'?year+'.'+month:format==='slash'?year+'/'+month:format==='hyphen'?year+'-'+month:format==='zh'?year+'年'+month+'月':text;
}
/** @param {string[]} order */
export function completeModuleOrder(order) {
  return [...new Set([...order, 'basics', ...SECTIONS])];
}
/** @param {PaperOptions} [p] */
export function presentation(p={}){
  /** @type {PaperOptions} */
  const overrides={};
  /** @type {Record<string,string[]>} */
  const entryOrder={};
  for(const key of SECTIONS){
    const order=p.entryOrder?.[key];
    if(Array.isArray(order)&&order.length<=200&&order.every(id=>typeof id==='string'&&/^[mr]:.{1,100}$/.test(id)))
      entryOrder[key]=[...new Set(order)];
  }
  if(Object.keys(entryOrder).length)overrides.entryOrder=entryOrder;
  for(const [key,options] of /** @type {['layout'|'font'|'density'|'pageMargin',string[][]][]} */ (Object.entries(OPTIONAL_STYLE_CHOICES))){
    if(p[key]!==options[0][0]&&options.some(([id])=>id===p[key]))overrides[key]=p[key];
  }
  return {...overrides,...(['dot','hyphen','zh','slash'].includes(/** @type {string} */ (p.dateFormat))?{dateFormat:p.dateFormat}:{}),template:TEMPLATES.some(t=>t[0]===p.template)?/** @type {string} */ (p.template):'standard',color:Object.hasOwn(COLORS,/** @type {string} */ (p.color))?/** @type {keyof COLORS} */ (p.color):'black',sectionOrder:[...new Set([...(p.sectionOrder??[]).filter(s=>SECTIONS.includes(s)),...SECTIONS])],hiddenSections:p.hiddenSections??[],hiddenExperienceIds:p.hiddenExperienceIds??[],hiddenSkillIds:p.hiddenSkillIds??[],...(p.moduleOrder?{moduleOrder:completeModuleOrder(p.moduleOrder)}:{}),...(p.sectionTitles?{sectionTitles:{...p.sectionTitles}}:{}),...(p.deletedSections?{deletedSections:[...p.deletedSections]}:{})};}
/** @param {unknown} value */
export const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
// A job title or a template choice alone is not a personal resume.
/** @param {PaperDocument | undefined | null} v */
export function hasResumeContent(v){const b=v?.basics??{};return !!([...Object.values(b),v?.summary].some(x=>typeof x==='string'&&x.trim())||(b.education??[]).some(e=>e.title||e.institution)||(v?.manualEntries??[]).some(e=>e.title?.trim()||e.body?.trim())||(v?.experiences??[]).length||(v?.skills??[]).length||(v?.certificates??[]).length);}
export const resumeCSS=`*{box-sizing:border-box}.resume-paper{width:210mm;height:297mm;padding:16mm;background:white;color:#222;font:14px/1.55 "Microsoft YaHei",Arial,sans-serif;overflow:hidden;position:relative;--accent:#20252b}.resume-paper h1{font-size:27px;margin:0 0 7px;line-height:1.25}.resume-paper p{margin:0}.resume-block{margin:0 0 7px;overflow-wrap:anywhere;white-space:pre-wrap;break-inside:avoid}.resume-identity{display:flow-root;min-height:20mm;border-bottom:2px solid var(--accent);padding-bottom:10px;margin-bottom:12px}.resume-identity p{margin:4px 0}.resume-photo{float:right;width:25mm;height:33mm;object-fit:cover;margin-left:12px}.resume-photo-placeholder{display:flex;align-items:center;justify-content:center;color:#8c779f;background:#faf8fc;border:1px solid #e1d8e9}.resume-photo-placeholder svg{width:72%;height:80%;fill:none;stroke:currentColor}.resume-section{color:var(--accent);font-size:16px;margin:13px 0 7px;padding-bottom:3px;border-bottom:1px solid var(--accent);break-after:avoid}.resume-entry{font-weight:600;margin:9px 0 4px;break-after:avoid}.resume-meta{font-weight:400;color:#444;font-size:13px}.resume-bullet{padding-left:14px;position:relative}.resume-bullet:before{content:'•';position:absolute;left:1px;color:var(--accent)}.resume-outline .resume-section{border:1px solid var(--accent);padding:4px 9px}.resume-outline .resume-identity{text-align:center;border-bottom:0}.resume-arc .resume-identity{border:0;border-radius:0 0 35px 0;background:color-mix(in srgb,var(--accent) 9%,white);padding:14px 18px}.resume-arc .resume-section{border:0;border-left:4px solid var(--accent);padding-left:9px}.resume-badge .resume-section{display:flex;align-items:center;gap:8px;border-bottom:0}.resume-badge .resume-section:before{content:'';width:7px;height:7px;background:var(--accent);transform:rotate(45deg)}.resume-badge .resume-section:after{content:'';flex:1;height:1px;background:var(--accent)}.resume-badge .resume-identity{border-bottom:1px solid var(--accent)}@page{size:A4;margin:0}@media print{.resume-photo-placeholder{display:none!important}html,body{margin:0!important;padding:0!important;background:white!important}.resume-paper{margin:0!important;box-shadow:none!important;break-after:page;print-color-adjust:exact;-webkit-print-color-adjust:exact}.resume-paper:last-child{break-after:auto}.resume-output-actions{display:none!important}}`;
export const templateCSS=`
.resume-paper.resume-current{--resume-body-size:14px;--resume-body-leading:1.55;--resume-section-gap:12px;--resume-paper-inset:40px;width:794px;height:1123px;padding:var(--resume-paper-inset);color:#182638;box-shadow:0 2px 13px #20344e17;font:var(--resume-body-size)/var(--resume-body-leading) 'Segoe UI','Microsoft YaHei',sans-serif}
.resume-current .resume-person{min-width:0;grid-area:1/1}.resume-paper.resume-current h1{font-size:26px;font-weight:700;line-height:1.25;margin:0 0 7px;color:var(--accent);letter-spacing:normal;overflow-wrap:anywhere}
.resume-paper.resume-current .resume-identity{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;column-gap:20px;border:0;border-bottom:1px solid color-mix(in srgb,var(--accent) 28%,white);padding:0 0 12px;margin:0 0 12px;text-align:left}
.resume-paper.resume-current .resume-has-photo-slot{grid-template-columns:minmax(0,1fr) 88px;min-height:129px}
.resume-paper.resume-current .resume-identity p{display:block;font-size:12px;font-weight:400;line-height:1.5;margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.resume-current .resume-info-item{display:inline;overflow-wrap:anywhere}.resume-current .resume-info-short{white-space:nowrap}.resume-current .resume-info-label{color:#43536a;white-space:nowrap}.resume-current .resume-info-value{word-break:break-all}.resume-current .resume-info-divider{margin:0 4px;color:#8b96a5}.resume-current .resume-info-intent .resume-info-value{font-weight:500}
.resume-paper.resume-current .resume-photo{grid-area:1/2;float:none;width:88px;height:116px;margin:0;object-fit:contain;border-radius:2px;align-self:start}
.resume-paper.resume-current .resume-section{display:block;font-size:15px;font-weight:700;color:var(--accent);border:0;border-bottom:1px solid color-mix(in srgb,var(--accent) 30%,white);background:transparent;line-height:1.4;padding:0 0 4px;margin:var(--resume-section-gap) 0 6px;letter-spacing:normal}
.resume-paper.resume-current .resume-section:before,.resume-paper.resume-current .resume-section:after{content:none}
.resume-paper.resume-current .resume-entry{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:1px 14px;margin:7px 0 3px;padding:0;border:0;font-size:14px;font-weight:600}
.resume-current .resume-entry>strong{flex:1;min-width:0;font-size:14px}.resume-current .resume-entry>span{margin-left:auto;font-size:12px;font-weight:400;white-space:nowrap;font-variant-numeric:tabular-nums}
.resume-paper.resume-current .resume-meta{display:flex;justify-content:space-between;align-items:baseline;gap:4px 14px;width:100%;font-size:12px;font-weight:400;line-height:1.5;color:#43536a}
.resume-current .resume-entry-description{min-width:0;flex:1}.resume-current .resume-entry-location{flex:none;max-width:38%;text-align:right;overflow-wrap:anywhere}
.resume-paper.resume-current .resume-bullet{padding-left:13px;position:relative;margin:var(--resume-bullet-gap,2px) 0;font-size:var(--resume-body-size);line-height:var(--resume-body-leading)}
.resume-paper.resume-current p.resume-block{font-size:var(--resume-body-size);line-height:var(--resume-body-leading);margin:var(--resume-paragraph-gap,3px) 0}
.resume-current.resume-standard .resume-section{border-bottom:0;border-left:3px solid var(--accent);background:color-mix(in srgb,var(--accent) 4%,white);padding:3px 9px}
.resume-current.resume-outline .resume-has-photo-slot{grid-template-columns:88px minmax(0,1fr);column-gap:24px}
.resume-current.resume-outline .resume-has-photo-slot .resume-person{grid-area:1/2}.resume-current.resume-outline .resume-photo{grid-area:1/1}
.resume-current.resume-outline .resume-section{position:relative;border:0;border-bottom:1px solid color-mix(in srgb,var(--accent) 45%,white);padding:0 0 4px 14px;background:transparent;border-radius:0}
.resume-current.resume-outline .resume-section:before{content:'';position:absolute;left:1px;top:6px;width:0;height:0;border:4px solid transparent;border-left:6px solid var(--accent)}
.resume-current.resume-arc .resume-identity{position:relative;grid-template-columns:minmax(0,1fr);justify-items:center;row-gap:8px;min-height:0;border:0;padding:0 20px 12px;text-align:center;border-radius:0;background:transparent}
.resume-current.resume-arc .resume-has-photo-slot{grid-template-rows:84px auto}
.resume-current.resume-arc .resume-identity:before{content:'';position:absolute;left:0;right:0;top:0;height:32px;border-radius:0 0 50% 50% / 0 0 22px 22px;background:color-mix(in srgb,var(--accent) 14%,white)}
.resume-current.resume-arc .resume-identity:first-child:before{left:calc(-1 * var(--resume-paper-inset));right:calc(-1 * var(--resume-paper-inset));top:calc(-1 * var(--resume-paper-inset));height:72px}
.resume-current.resume-arc .resume-person{position:relative;grid-area:auto;max-width:100%}.resume-current.resume-arc .resume-has-photo-slot .resume-person{grid-area:2/1}
.resume-current.resume-arc .resume-photo{position:relative;grid-area:1/1;width:64px;height:84px}.resume-current.resume-arc .resume-identity p{justify-content:center}
.resume-current.resume-arc .resume-section{display:flex;align-items:center;justify-content:center;gap:12px;padding:1px 0;margin-top:calc(var(--resume-section-gap) - 2px);margin-bottom:5px;border:0;letter-spacing:.03em}
.resume-current.resume-arc .resume-section:before,.resume-current.resume-arc .resume-section:after{content:'';height:1px;flex:1;min-width:0;background:color-mix(in srgb,var(--accent) 38%,white);border:0;border-radius:0;transform:none}
.resume-current.resume-badge .resume-identity{border-bottom:0}
.resume-current.resume-badge .resume-section{display:flex;align-items:center;gap:9px;border:0;background:transparent;padding:1px 0;border-radius:0}
.resume-current.resume-badge .resume-section:before{content:'';width:7px;height:7px;flex:none;border:0;border-radius:50%;background:var(--accent);transform:none}
.resume-current.resume-badge .resume-section:after{content:'';height:1px;flex:1;min-width:0;background:color-mix(in srgb,var(--accent) 25%,white)}
/* Keep the entry's identifiers and its supporting information on distinct lines.
   Container-sized tracks also work in archived print frames. */
.resume-paper.resume-current .resume-entry{display:grid;grid-template-columns:minmax(0,1fr) fit-content(40%);align-items:baseline;gap:2px 16px;margin:var(--resume-entry-gap,8px) 0 var(--resume-paragraph-gap,3px)}
.resume-current .resume-entry>strong{grid-column:1;grid-row:1;font-weight:700;overflow-wrap:anywhere}
.resume-current .resume-entry>.resume-entry-date{grid-column:2;grid-row:1;min-width:0;max-width:100%;text-align:right;white-space:normal;overflow-wrap:anywhere}
.resume-current .resume-entry>.resume-meta{grid-column:1/-1;grid-row:2;min-width:0}
.resume-current .resume-skill-row{position:relative;display:flex;flex-wrap:wrap;align-items:flex-start;--skill-gap:24px;gap:var(--resume-paragraph-gap,3px) var(--skill-gap);margin:var(--resume-paragraph-gap,3px) 0}
.resume-current .resume-skill-row>.resume-skill{flex:1 0 max-content;min-width:calc((100% - var(--skill-gap)) / 2);max-width:100%}
.resume-current .resume-skill{min-width:0;overflow-wrap:anywhere}
.resume-current .resume-skill strong,.resume-current .resume-skill span{display:block}
.resume-current .resume-skill strong,.resume-current .resume-entry.resume-skill-heading>strong{font-weight:400}
.resume-current .resume-entry.resume-skill-heading{grid-template-columns:minmax(0,1fr)}
.resume-paper.resume-current[data-resume-density="compact"]{--resume-body-leading:1.38;--resume-section-gap:9px;--resume-entry-gap:6px;--resume-bullet-gap:1px;--resume-paragraph-gap:2px}
.resume-paper.resume-current[data-resume-density="relaxed"]{--resume-body-leading:1.72;--resume-section-gap:16px;--resume-entry-gap:11px;--resume-bullet-gap:4px;--resume-paragraph-gap:5px}
.resume-paper.resume-current[data-resume-margin="narrow"]{--resume-paper-inset:28px}
.resume-paper.resume-current[data-resume-margin="wide"]{--resume-paper-inset:56px}
.resume-paper.resume-current[data-resume-margin="narrow"]:after{bottom:10px}
.resume-paper[data-resume-font="hei"]{font-family:SimHei,"Microsoft YaHei",sans-serif}
.resume-paper[data-resume-font="song"]{font-family:SimSun,NSimSun,"Songti SC",serif}
.resume-paper-columns{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(0,1fr);align-items:start;gap:22px}
.resume-paper-columns>div{min-width:0;display:flow-root}
.resume-current .resume-paper-side .resume-skill-row{--skill-gap:12px}
.resume-current .resume-paper-side .resume-entry{column-gap:7px}
.resume-paper.resume-current:after{content:attr(data-page);position:absolute;bottom:18px;right:var(--resume-paper-inset);color:#8b96a5;font-size:9px}
`;
/** @param {PaperDocument} v @param {PaperBasics} b @param {string} photo */
function currentIdentity(v,b,photo){
  /** @param {ContactPair} pair @param {number} index */
  const field=([label,value],index)=>{const divider=index?'<span class="resume-info-divider" aria-hidden="true">|</span>':'';return `<span class="resume-info-item${String(value).length<=24&&!String(value).includes('\n')?' resume-info-short':''}">${label?`<span class="resume-info-label">${divider}${escape(label)}：</span>`:divider}<span class="resume-info-value">${escape(value)}</span></span>`;};
  /** @param {string} kind @param {ContactPair[]} fields */
  const row=(kind,fields)=>{const items=fields.filter(([,value])=>value).map(field);return items.length?`<p class="resume-info-row resume-info-${kind}">${items.join('')}</p>`:'';};
  /** @param {string | undefined} value @param {string} suffix */
  const unit=(value,suffix)=>value&&(/^\d+(?:\.\d+)?$/.test(value)?value+' '+suffix:value);
  const contact=row('contact',b.phone||b.email?[['电话',b.phone],['邮箱',b.email],['现居',personalLocationLabel(b.location)]]:[['联系',b.contact],['现居',personalLocationLabel(b.location)]]);
  const personal=row('personal',[['性别',b.gender],['出生',b.birthDate||b.birthMonth||b.birthYear],['籍贯',b.hometown],['身高',unit(b.height,'cm')],['体重',unit(b.weight,'kg')],['民族',b.ethnicity],['政治面貌',b.politicalStatus],['婚姻',b.maritalStatus],['语言',b.languages]]);
  const intent=row('intent',[['求职方向',v.targetRole??b.targetRole],['意向城市',b.expectedCity],['类型',b.employmentType],['到岗',b.availability]]);
  const social=row('social',[['网站',b.website],['GitHub',b.github],['作品集',b.portfolio],['LinkedIn',b.linkedin],['微信',b.wechat]]);
  return photo||b.name||contact||personal||intent||social?`<header class="resume-block resume-identity${photo?' resume-has-photo-slot':''}"><div class="resume-person">${b.name?`<h1>${escape(b.name)}</h1>`:''}${contact}${personal}${intent}${social}</div>${photo}</header>`:'';
}
const legacySectionLabels={...SECTION_LABELS,work:'实习与工作经历',campus:'校园与组织经历',summary:'个人优势 / 自我评价'};
// Both editor and paper use the same stable merge of references and authored entries.
// Older documents keep their existing printed order (references, then manual entries).
/** @template T @param {PaperOptions} p @param {string} key @param {T[]} rows @param {(item:T)=>string} token */
export function orderedResumeEntries(p,key,rows,token){
  const rank=new Map(p.entryOrder?.[key]?.map((id,index)=>[id,index]));
  return rows.sort((a,b)=>(rank.get(token(a))??rank.size)-(rank.get(token(b))??rank.size));
}

/** @param {string | undefined} text */
const linesOf=text=>(text??'').split('\n').filter(line=>line.trim());

/** @param {string} section @param {string} [title] @param {PaperDetail} [details] @param {string} [format] */
function entryHeader(section,title='',details={},format){
  const d=details??{};
  const primary=(section==='education'||section==='work')?(d.institution||title):(title||d.institution);
  const secondary=[...new Set([d.role,d.major,d.degree,d.institution,title].filter(value=>value?.trim()&&value!==primary))];
  if(d.expectedGraduation)secondary.push('预计毕业 '+resumeDate(d.expectedGraduation,format));
  const dates=[d.start,d.end].filter(Boolean).map(value=>resumeDate(value,format)).join(' — ');
  const location=d.location?.trim();
  if(!primary&&!dates&&!secondary.length&&!location)return '';
  const meta=secondary.length||location?`<div class="resume-meta"><span class="resume-entry-description">${secondary.map(escape).join(' · ')}</span>${location?`<span class="resume-entry-location">${escape(location)}</span>`:''}</div>`:'';
  return `<div class="resume-block resume-entry${section==='skills'?' resume-skill-heading':''}">${primary?`<strong>${escape(primary)}</strong>`:''}${dates?`<span class="resume-entry-date">${escape(dates)}</span>`:''}${meta}</div>`;
}

/** @param {SkillCell[]} items */
function skillBlocks(items){
  /** @type {string[]} */
  const blocks=[];
  /** @type {string[]} */
  const cells=[];
  function flush(){
    if(cells.length)blocks.push(`<div class="resume-block resume-skill-row" data-skill-list>${cells.join('\n')}</div>`);
    cells.length=0;
  }
  /** @param {string} name @param {string} body */
  function add(name,body){
    cells.push(`<div class="resume-skill">${name?`<strong>${escape(name)}</strong>`:''}${body?`<span>${escape(body)}</span>`:''}</div>`);
  }
  for(const {name='',body=''} of items){
    if(!name.trim()&&!body.trim())continue;
    const lines=linesOf(body);
    if(name.trim()&&lines.length>1){
      flush();
      blocks.push(`<div class="resume-block resume-entry resume-skill-heading"><strong>${escape(name)}</strong></div>`);
      for(const line of lines)add('',line);
      flush();
    }else add(name,lines[0]??'');
  }
  flush();
  return blocks;
}

// Flex layout uses the actual paper width and glyphs. Keep each visual row together
// during pagination, while leaving a long single entry free to span pages.
/** @param {DocumentFragment} fragment @param {HTMLElement} page */
function paginateSkillRows(fragment,page){
  const doc=page.ownerDocument;
  const groups=[...fragment.querySelectorAll('[data-skill-list]')].map(group=>{
    const anchor=doc.createComment('skills');
    group.replaceWith(anchor);
    page.append(group);
    return {group,anchor};
  });
  const measured=groups.map(({group})=>[.../** @type {HTMLCollectionOf<HTMLElement>} */ (group.children)].map(cell=>({cell,top:cell.offsetTop})));
  for(const [index,{group,anchor}] of groups.entries()){
    const rows=doc.createDocumentFragment();
    /** @type {HTMLDivElement | undefined} */
    let row;
    /** @type {number | undefined} */
    let previousTop;
    for(const {cell,top} of measured[index]){
      if(top!==previousTop){
        row=doc.createElement('div');row.className='resume-block resume-skill-row';
        rows.append(row);previousTop=top;
      }
      // The first measured cell always starts a row (offsetTop is numeric).
      /** @type {HTMLDivElement} */ (row).append(cell);
    }
    group.remove();
    anchor.replaceWith(rows);
  }
}

/** @param {PaperDocument} v @param {{editableIds?:string[]}} [options] */
export function resumeBlocks(v,{editableIds=[]}={}){
  const p=presentation(v.presentation),b=v.basics??{},blocks=[],editable=new Set(editableIds);
  /** @type {Record<string,string>} */
  const labels=v.editorVersion===2?SECTION_LABELS:legacySectionLabels;
  const photo=!isResumePlaceholder(b.photo)&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(/** @type {string} */ (b.photo))?`<img class="resume-photo" src="${b.photo}" alt="个人照片">`:'';
  const identity=currentIdentity(v,b,photo);
  /** @param {string} text */
  const bullet=text=>`<div class="resume-block resume-bullet">${escape(text)}</div>`;
  /** @param {string[]} rows @param {string | undefined} text @param {string} [id] */
  function addBody(rows,text,id){
    const points=linesOf(text);
    if(id&&editable.has(id)){
      // One saved description can own multiple explicitly separated points.
      rows.push(`<div data-resume-bullet-id="${escape(id)}">${(points.length?points:['']).map(bullet).join('')}</div>`);
    }else for(const point of points)rows.push(bullet(point));
  }
  const order=p.moduleOrder??['basics',...p.sectionOrder];
  const first=p.layout==='focus'?['basics','work','project']:p.layout==='classic'?['basics','education']:p.layout==='columns'?['basics']:[];
  for(const key of [...new Set([...first,...order])]){
    if(p.hiddenSections.includes(key)||p.deletedSections?.includes(key))continue;
    if(key==='basics'){if(identity)blocks.push(identity);continue;}
    /** @type {string[]} */
    const rows=[];
    const manual=(v.manualEntries??[]).filter(item=>item.section===key);
    /** @param {string | undefined} title @param {PaperDetail | undefined} d */
    const header=(title,d)=>{const html=entryHeader(key,title,d,p.dateFormat);if(html)rows.push(html);};
    const education=key==='education'?(b.education??[]).filter(row=>!p.hiddenExperienceIds.includes(/** @type {string} */ (row.id))&&Object.entries(row).some(([k,x])=>k!=='id'&&x?.trim())):[];
    for(const row of education){header(row.title,row);addBody(rows,row.courses);}
    if(key==='summary'&&v.summary?.trim())rows.push(`<p class="resume-block">${escape(v.summary)}</p>`);
    const references=key==='skills'?(v.skills??[]).filter(s=>!p.hiddenSkillIds.includes(/** @type {string} */ (s.id)))
      :key==='certificates'?(v.certificates??[])
      :(v.experiences??[]).filter(e=>/** @type {Readonly<Record<string,readonly string[]>>} */ (experienceKinds)[key]?.includes(/** @type {string} */ (e.kind))&&!p.hiddenExperienceIds.includes(/** @type {string} */ (e.experienceId))&&!education.length);
    /** @type {{item:PaperEntry,token:string,authored?:boolean}[]} */
    const entries=orderedResumeEntries(p,key,[
      ...references.map(item=>({item,token:'r:'+(item.experienceId??item.id)})),
      ...manual.map(item=>({item,token:'m:'+item.id,authored:true}))
    ],row=>row.token);
    /** @type {SkillCell[]} */
    let skills=[];
    for(const {item,authored} of entries){
      if(!authored){
        if(key==='skills')skills.push({name:item.name,body:typeof item.description==='string'?item.description:''});
        else if(key==='certificates'){header(item.name,{start:item.date,role:item.issuer});addBody(rows,item.description);}
        else{
          header(item.title,item.resumeDetails);addBody(rows,item.resumeDetails?.courses);
          for(const fact of item.bullets??[])addBody(rows,fact.text,fact.id);
        }
      }else if(key==='skills'){
          const id='manual:'+item.id;
          if(editable.has(id)||Object.values(item.details??{}).some(value=>value?.trim())){
            rows.push(...skillBlocks(skills));skills=[];header(item.title,item.details);addBody(rows,item.body,id);
          }else if(!item.title?.trim()){
            for(const line of linesOf(item.body))skills.push({body:line});
          }else skills.push({name:item.title,body:item.body});
      }else{header(item.title,item.details);addBody(rows,item.details?.courses);addBody(rows,item.body,'manual:'+item.id);}
    }
    if(skills.length)rows.push(...skillBlocks(skills));
    if(rows.length)blocks.push(`<h2 class="resume-block resume-section" data-resume-section="${key}">${escape(p.sectionTitles?.[key]||labels[key])}</h2>`,...rows);
  }
  return blocks;
}

// Each column has its own page cursor. Columns on the same sheet share its
// measured bottom edge, including the space taken by the full-width identity.
/** @param {DocumentFragment} fragment @param {HTMLElement} first @param {()=>HTMLElement} next @param {(value:HTMLElement)=>number} bottom @param {HTMLElement|null} [unmeasuredRoot] */
function placeBlocks(fragment,first,next,bottom,unmeasuredRoot){
  let container=first;
  /** @type {number} */
  let limit;
  function advance(){container=next();limit=bottom(container);return container;}
  /** @param {Element} el */
  const fits=el=>el.getBoundingClientRect().bottom<=limit+.5;
  paginateSkillRows(fragment,container);
  const blocks=[...fragment.children];
  // Most columns fit without a break. Batch their insertion and measure the
  // actual layout once. Overflow still uses the full heading/split algorithm.
  if(blocks.length)container.append(fragment);
  // On first open, check visibility and the paper edge in the same layout
  // as the actual blocks. Never split text in a hidden container.
  if(unmeasuredRoot&&!unmeasuredRoot.getClientRects().length)return false;
  // Keep the consecutive prefix that already fits in the measured sheet.
  // Recheck headings next to an overflow with the original look-ahead probe,
  // including its 160-character rule. Never estimate heights from text length.
  /** @type {HTMLElement | undefined} */
  let measured;
  /** @param {number} start */
  function keepPrefix(start){
    for(;;){
      measured=container;
      limit=bottom(container);
      let end=start;
      while(end<blocks.length&&fits(blocks[end]))end++;
      if(end===blocks.length)return end;
      // The measured overflow is already the exact heading probe for
      // a short block. Move that heading (and its section) with it.
      // Longer look-ahead text or an empty page needs the full split path.
      const overflow=end;
      while(end>start&&blocks[end-1].matches('.resume-section,.resume-entry'))end--;
      fragment.append(...blocks.slice(end));
      if(end===start||overflow>end&&(
        blocks[overflow].textContent.length>160||overflow-end>2||
        overflow-end===2&&(!blocks[end].matches('.resume-section')||!blocks[end+1].matches('.resume-entry'))
      ))return end;
      container=next();
      container.append(fragment);
      start=end;
    }
  }
  if(!blocks.length)return;
  for(let index=keepPrefix(0);index<blocks.length;index++){
    if(measured!==container){
      container.append(fragment);
      index=keepPrefix(index);
      if(index===blocks.length)return;
    }
    let block=blocks[index];
    container.append(block);
    if(block.matches('.resume-section,.resume-entry')&&blocks[index+1]){
      const probe=/** @type {Element} */ (blocks[index+1].cloneNode(true));
      if(probe.textContent.length>160)probe.textContent=probe.textContent.slice(0,160);
      container.append(probe);
      const room=fits(probe);
      probe.remove();
      if(!room&&container.children.length>1){
        const heading=block.previousElementSibling?.matches('.resume-section')?block.previousElementSibling:null;
        block.remove();heading?.remove();advance();
        if(heading)container.append(heading);
        container.append(block);
      }
    }
    if(fits(block))continue;
    if(container.children.length>1&&!block.previousElementSibling?.matches('.resume-section,.resume-entry')){
      block.remove();advance().append(block);
    }
    if(fits(block))continue;
    // Split only an oversized block, keeping the original text on every page.
    let rest=block.textContent;
    while(rest){
      let low=1,high=rest.length,best=0;
      while(low<=high){
        const mid=Math.floor((low+high)/2);
        block.textContent=rest.slice(0,mid);
        if(fits(block)){best=mid;low=mid+1;}else high=mid-1;
      }
      if(!best){block.remove();advance().append(block);continue;}
      block.textContent=rest.slice(0,best);rest=rest.slice(best);
      if(rest){block=/** @type {Element} */ (block.cloneNode(false));advance().append(block);}
    }
  }
}

/** @param {Document} doc @param {PaperDocument} v @param {HTMLElement} root @param {string} [markup] */
export function paginateResume(doc,v,root,markup){
  const p=presentation(v.presentation);
  const firstPreview=markup!==undefined&&!root.firstChild&&p.layout!=='columns';
  if(!firstPreview&&!root.getClientRects().length)return null;
  const previousTransform=root.style.transform,previousZoom=root.style.zoom;
  root.style.transform='none';root.style.zoom='1';
  try{
    root.replaceChildren();
    const template=doc.createElement('template');
    template.innerHTML=markup??resumeBlocks(v).join('');
    const makePage=()=>{
      const page=doc.createElement('article');
      page.className='resume-paper resume-'+p.template+' resume-current';
      page.dataset.resumeDensity=p.density??'standard';page.dataset.resumeMargin=p.pageMargin??'standard';
      page.dataset.resumeFont=p.font??'default';page.dataset.resumeLayout=p.layout??'template';
      page.style.setProperty('--accent',(v.editorVersion===2?EDITOR_COLORS:COLORS)[p.color]);
      root.append(page);return page;
    };
    /** @param {HTMLElement} container */
    const bottom=container=>{
      const paper=/** @type {HTMLElement} */ (container.closest('.resume-paper'));
      return paper.getBoundingClientRect().bottom-parseFloat(/** @type {Window} */ (doc.defaultView).getComputedStyle(paper).paddingBottom);
    };
    const first=makePage();
    if(p.layout==='columns'){
      const identity=doc.createDocumentFragment(),main=doc.createDocumentFragment(),side=doc.createDocumentFragment();
      let target=main;
      for(const block of [.../** @type {HTMLCollectionOf<HTMLElement>} */ (template.content.children)]){
        if(block.matches('.resume-identity')){identity.append(block);continue;}
        if(block.dataset.resumeSection)target=['education','skills'].includes(block.dataset.resumeSection)?side:main;
        target.append(block);
      }
      placeBlocks(identity,first,makePage,bottom);
      /** @type {Record<PaperColumn,HTMLElement>[]} */
      const sheets=[];
      /** @param {number} index */
      function columns(index){
        if(!sheets[index]){
          const paper=index===0?/** @type {Element} */ (root.lastElementChild):makePage();
          const grid=doc.createElement('div');grid.className='resume-paper-columns';
          const mainCol=doc.createElement('div'),sideCol=doc.createElement('div');
          mainCol.className='resume-paper-main';sideCol.className='resume-paper-side';
          grid.append(mainCol,sideCol);paper.append(grid);sheets.push({main:mainCol,side:sideCol});
        }
        return sheets[index];
      }
      for(const [name,fragment] of /** @type {[PaperColumn,DocumentFragment][]} */ ([['main',main],['side',side]])){
        if(!fragment.children.length)continue;
        let index=0;
        placeBlocks(fragment,columns(index)[name],()=>columns(++index)[name],bottom);
      }
    }else if(placeBlocks(template.content,first,makePage,bottom,firstPreview?root:null)===false){
      first.remove();return null;
    }
    const count=root.children.length;
    for(const [i,page] of [.../** @type {HTMLCollectionOf<HTMLElement>} */ (root.children)].entries())page.dataset.page=(i+1)+' / '+count;
    root.dataset.pages=String(count);root.dataset.ready='true';return count;
  }finally{root.style.transform=previousTransform;root.style.zoom=previousZoom;}
}
