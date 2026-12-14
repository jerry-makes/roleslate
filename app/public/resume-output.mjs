import {paginateResume} from '/resume-layout.mjs';
const data=JSON.parse(document.getElementById('resume-data').textContent);
await document.fonts.ready;
await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
paginateResume(document,data,document.getElementById('resume-output'));
const button=document.getElementById('resume-output-print');button.disabled=false;button.textContent='打印 / 保存为 PDF';button.onclick=()=>window.print();
