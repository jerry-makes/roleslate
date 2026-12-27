// @ts-check
import {showReadPlaceholder} from './read-state.mjs';
import {closeIcon,emptyState} from './ui-surfaces.mjs';
import {afterSurfaceExit} from './surface-motion.mjs';

/** @template {keyof HTMLElementTagNameMap} T @param {HTMLElement} parent @param {T} tag @param {string|undefined} value @param {string} className */
function add(parent,tag,value,className){
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  if(className)node.className=className;
  parent?.append(node);
  return node;
}
/** @param {HTMLAnchorElement} button */
function sourceIcon(button){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M13 4h7v7m0-7-9 9m-1-8H5v15h14v-5');svg.append(path);button.append(svg);
  return svg;
}
/** @param {HTMLElement} parent @param {import("../../ui/src/company-contract").CompanyDestination} destination */
function urlLink(parent,{url,kind}){
  let parsed;
  try{parsed=new URL(url);}catch{return null;}
  if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)return null;
  const link=add(parent,'a',undefined,'pool-company-source-link');
  link.href=parsed.href;link.target='_blank';link.rel='noopener noreferrer';
  sourceIcon(link);link.append(kind==='apply'?'去投递':'查看原文');
  return link;
}
/** @param {string} title @param {string} company */
export function companySummaryTitle(title,company){
  const original=title.trim();
  let label=original.replace(/^(?:\(高级\)|（高级）)\s*/u,'');
  const employer=String(company??'').normalize('NFKC').replace(/\s+/gu,'');
  const knownBrandTitle=original.normalize('NFKC')==='成本兼收货主管(万怡酒店)';
  while(label){
    const suffix=/(?:\(([^()]*)\)|（([^（）]*)）)\s*$/u.exec(label);
    if(!suffix)break;
    const note=(suffix[1]??suffix[2]).normalize('NFKC').trim();
    const compact=note.replace(/\s+/gu,'');
    const code=/^(?:J\d{4,}|(?:岗位|职位)(?:编号|编码)\s*:?\s*[A-Z\d_-]+)$/iu.test(note);
    const repeatedEmployer=compact.length>=2&&(compact===employer||
      /(?:酒店|集团|公司)$/u.test(compact)&&employer.includes(compact));
    if(!code&&!repeatedEmployer&&!(knownBrandTitle&&note==='万怡酒店'))break;
    label=label.slice(0,suffix.index).trimEnd();
  }
  return label||original;
}

/** @typedef {typeof import("../../ui/src/CompanyPicker.tsx").mountCompanyPicker} Mount
 * @param {Omit<Parameters<Mount>[0],"summaryTitle"|"urlLink"|"closeIcon"|"emptyState"|"afterSurfaceExit"|"placeholder"> & {mount:Mount}} options */
export function installPoolCompanyView({mount,...host}){
  return mount({
    ...host,summaryTitle:companySummaryTitle,urlLink,closeIcon,emptyState,afterSurfaceExit,
    placeholder:showReadPlaceholder
  });
}
