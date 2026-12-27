// @ts-check
/**
 * @typedef {import('../ui/src/resume-paper-contract').PaperDocument} Paper
 * @typedef {import('../ui/src/resume-paper-contract').PaperEntry} PaperEntry
 * @typedef {PaperEntry & {id:string}} Manual
 * @typedef {Omit<Paper,'manualEntries'|'experiences'> & {
 *   previewOnly?:boolean;language?:string;manualEntries?:Manual[];
 *   experiences?:(PaperEntry & {bullets:{text:string}[]})[]
 * }} PrintDocument
 */
import {resumeCSS as baseCSS,templateCSS,resumeBlocks,escape,presentation,COLORS,EDITOR_COLORS} from './public/resume-layout.mjs';
const resumeCSS=baseCSS+templateCSS;
/** @param {PrintDocument} variant */
export function printResumeHtml(variant){
  if(variant.previewOnly)throw Error('resume_example_not_exportable');
  // Only displayed content enters the output, not fact IDs or model reasoning.
  const v={language:variant.language??'zh',basics:structuredClone(variant.basics??{}),targetRole:variant.targetRole??'',summary:variant.summary??'',presentation:presentation(variant.presentation),
    experiences:(variant.experiences??[]).map(e=>({title:e.title,kind:e.kind,experienceId:e.experienceId,resumeDetails:e.resumeDetails,bullets:e.bullets.map(b=>({text:b.text}))})),skills:variant.skills??[],certificates:variant.certificates??[],...(variant.editorVersion===2?{editorVersion:2,manualEntries:(variant.manualEntries??[]).map(e=>({section:e.section,title:e.title,body:e.body,details:structuredClone(e.details)}))}:{})};
  if(v.basics.birthMonth)delete v.basics.birthYear;
  const p=v.presentation;
  // Preserve interleaving without exporting draft IDs or deleted references.
  if(p.entryOrder){
    /** @type {Map<string,string>} */
    const tokens=new Map();
    v.manualEntries?.forEach((item,i)=>{
      tokens.set('m:'+/** @type {Manual[]} */ (variant.manualEntries)[i].id,'m:'+i);
      /** @type {PaperEntry} */ (item).id=String(i);
    });
    for(const item of [...v.experiences,...v.skills,...v.certificates]){
      const token='r:'+(item.experienceId??/** @type {PaperEntry} */ (item).id);
      tokens.set(token,token);
    }
    for(const key of Object.keys(p.entryOrder))p.entryOrder[key]=/** @type {string[]} */ (p.entryOrder[key].map(id=>tokens.get(id)).filter(Boolean));
  }
  return `<!doctype html><html lang="${escape(v.language)}"><head><meta charset="utf-8"><title>${escape(v.basics.name||'简历')}</title><style>${resumeCSS}body{margin:0;background:#e8ebef}#resume-output{width:210mm;margin:auto}.resume-paper{margin:16px auto;box-shadow:0 2px 12px #0002}.resume-output-actions{padding:23px 28px;display:flex;align-items:center;gap:10px;min-height:90px;background:#f5f8fe}.resume-output-actions a,.resume-output-actions button{font:14px/1.5 "Microsoft YaHei UI",sans-serif;padding:8px 12px;border:1px solid #c8d9f0;border-radius:7px;text-decoration:none;background:white;color:#315db8;cursor:pointer}.resume-output-actions button{background:#315db8;color:white;border-color:#315db8}.resume-output-actions button:disabled{background:#eef2f8;color:#526780;border-color:#c8d9f0;cursor:not-allowed}@media screen{body{background:#e9eff8}#resume-output{padding-top:14px}}</style><script type="module" src="/resume-output.mjs"></script></head><body><div class="resume-output-actions"><button id="resume-output-print" disabled>正在排版…</button></div><main id="resume-output"><article class="resume-paper resume-${p.template} resume-current" data-resume-density="${p.density??'standard'}" data-resume-margin="${p.pageMargin??'standard'}" data-resume-layout="${p.layout??'template'}" data-resume-font="${p.font??'default'}" style="--accent:${(v.editorVersion===2?EDITOR_COLORS:COLORS)[p.color]}">${resumeBlocks(v).join('')}</article></main><script type="application/json" id="resume-data">${JSON.stringify(v).replaceAll('<','\\u003c')}</script></body></html>`;
}
