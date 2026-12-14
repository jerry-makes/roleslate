// Shared only by the four interactive platform adapters; other importers keep their policies.
import {compile} from 'html-to-text';
const toText=compile({wordwrap:false,preserveNewlines:true,limits:{maxInputLength:undefined},selectors:[
 {selector:'a',options:{ignoreHref:true}},
 ...['h1','h2','h3','h4','h5','h6'].map(selector=>({selector,options:{uppercase:false}})),
 ...['script','style','nav','header','footer'].map(selector=>({selector,format:'skip'}))
]});
export function platformContentText(value){
 if(value==null)return '';
 if(typeof value!=='string'||value.length>50000)throw Error('source_incomplete_details');
 const text=/<\/?[a-z][\w:-]*(?:\s[^<>]*|\s*\/?)>/i.test(value)?toText(value):value;
 const result=text.replace(/\r\n?/g,'\n').trim();if(result.length>50000)throw Error('source_incomplete_details');return result;
}
// Serialized into the isolated page; keep this function free of module closures.
export function readPlatformDOMContent(selector){
 const visible=node=>{const style=getComputedStyle(node);return style.visibility!=='hidden'&&style.display!=='none'&&(node.getClientRects().length||style.display==='contents');};
 const nodes=[...document.querySelectorAll(selector)].filter(visible);
 return nodes.filter(node=>!nodes.some(other=>other!==node&&other.contains(node)))
  .map(node=>{const clone=node.cloneNode(true),originals=[...node.querySelectorAll('*')],copies=[...clone.querySelectorAll('*')];for(let i=0;i<originals.length;i++)if(!visible(originals[i])||originals[i].matches('script,style,input,textarea,select,button'))copies[i].remove();return clone.innerHTML;}).join('\n').trim();
}
