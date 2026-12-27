// @ts-check
import {paginateResume} from '/resume-layout.mjs';
/** @type {import('../../ui/src/resume-paper-contract').PaperDocument} */
const data=JSON.parse(/** @type {HTMLElement} */ (document.getElementById('resume-data')).textContent);
await document.fonts.ready;
await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
paginateResume(document,data,/** @type {HTMLElement} */ (document.getElementById('resume-output')));
const button=/** @type {HTMLButtonElement} */ (document.getElementById('resume-output-print'));button.disabled=false;button.textContent='打印 / 保存为 PDF';button.onclick=()=>window.print();
