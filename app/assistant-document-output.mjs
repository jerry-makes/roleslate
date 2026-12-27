// @ts-check
import {readFileSync} from 'node:fs';
import {crc32} from './public/docx-text.mjs';
import {validStoredDocument} from './assistant-document-schema.mjs';

const questionMotion=readFileSync(new URL('./public/assistant-question-motion.css',import.meta.url),'utf8');
/** @param {string} value */
const escape=value=>value.replace(/[&<>"']/g,ch=>(/** @type {Record<string,string>} */ ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]));
/** @param {Record<string,string>} entries */
function archive(entries){
 const local=[],central=[];let offset=0;
 for(const [name,xml] of Object.entries(entries)){
  const data=Buffer.from(xml),label=Buffer.from(name),crc=crc32(data);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(label.length,26);
  local.push(h,label,data);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4,28);c.writeUInt32LE(offset,42);central.push(c,label);offset+=30+label.length+data.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);
}
/** @param {import("../ui/src/agent-store-contract").StoredDocument} d @param {string} format */
export function encodeAssistantDocument(d,format){
 validStoredDocument(d);
 if(format==='html'){
  const content=d.sections.map(s=>s.type==='qa'?'<details><summary>'+escape(s.heading)+'</summary><p>'+escape(s.answer)+'</p></details>':'<section><h2>'+escape(s.heading)+'</h2>'+(s.type==='text'?'<p>'+escape(s.body)+'</p>':'<table>'+s.rows.map((r,i)=>'<tr>'+r.map(c=>i?'<td>'+escape(c)+'</td>':'<th>'+escape(c)+'</th>').join('')+'</tr>').join('')+'</table>')+'</section>').join('\n');
  return Buffer.from('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>'+escape(d.title)+'</title><style>body{font:16px/1.75 system-ui,sans-serif;max-width:48rem;margin:auto;padding:2rem 1rem;color:#252438;overflow-wrap:anywhere}details,section{padding:1rem 0;border-bottom:1px solid #dedbe5}summary{cursor:pointer;font-weight:600;padding:6px 12px}details>p{padding-inline:12px}p,td{white-space:pre-wrap}table{width:100%;border-collapse:collapse}th,td{padding:.5em;border:1px solid #ccc;text-align:left}'+questionMotion+'</style><main class="assistant-qa"><h1>'+escape(d.title)+'</h1>'+content+'</main></html>');
 }
 if(format!=='docx')throw Error('document_invalid');
 const rel='http://schemas.openxmlformats.org/package/2006/relationships',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships',w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
 const qa=d.kind==='qa';
 const settingsType='application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml';
 const settings='<w:settings xmlns:w="'+w+'"><w:view w:val="print"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
 const normal='<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>';
 /** @param {string} text */
 const p=(text,style='',fold=false)=>'<w:p>'+(style?'<w:pPr><w:pStyle w:val="'+style+'"/>'+(fold?'<w:outlineLvl w:val="0"/><w15:collapsed w:val="true"/>':'')+'</w:pPr>':'')+'<w:r>'+text.split(/\r?\n/).map(line=>'<w:t xml:space="preserve">'+escape(line)+'</w:t>').join('<w:br/>')+'</w:r></w:p>';
 let body=p(d.title,'Title');for(const s of d.sections){body+=p(s.heading,'Heading1',d.kind==='qa'&&s.type==='qa');if(s.type==='table')body+='<w:tbl><w:tblPr><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="DAD5E0"/>').join('')+'</w:tblBorders></w:tblPr><w:tblGrid>'+s.rows[0].map(()=>'<w:gridCol w:w="'+Math.floor(9000/s.rows[0].length)+'"/>').join('')+'</w:tblGrid>'+s.rows.map(r=>'<w:tr>'+r.map(t=>'<w:tc>'+p(t)+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';else body+=p(s.type==='qa'?s.answer:s.body,s.type==='qa'?'Normal':'')}
 return archive({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'+(qa?'<Override PartName="/word/settings.xml" ContentType="'+settingsType+'"/>':'')+'</Types>',
 '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="r1" Type="'+office+'/officeDocument" Target="word/document.xml"/></Relationships>',
 'word/_rels/document.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="r1" Type="'+office+'/styles" Target="styles.xml"/>'+(qa?'<Relationship Id="r2" Type="'+office+'/settings" Target="settings.xml"/>':'')+'</Relationships>',
 ...(qa?{'word/settings.xml':settings}:{}),
 'word/document.xml':'<w:document xmlns:w="'+w+'"'+(d.kind==='qa'?' xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w15"':'')+'><w:body>'+body+'<w:sectPr/></w:body></w:document>',
 'word/styles.xml':'<w:styles xmlns:w="'+w+'">'+(qa?normal:'')+'<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>'+(qa?'<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>':'')+'<w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>'});
}
