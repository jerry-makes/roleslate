import groupedReadings from './job-title-readings.json' with {type:'json'};

// ICU supplies single-character readings. Resolve common polyphonic terms in job titles as words.
const phrases=new Map(Object.entries({
 银行:'yin hang',行业:'hang ye',行长:'hang zhang',行政:'xing zheng',发行:'fa xing',行员:'hang yuan',
 音乐:'yin yue',乐器:'yue qi',乐理:'yue li',重庆:'chong qing',重工:'zhong gong',会计:'kuai ji',
 调研:'diao yan',调度:'diao du',调试:'tiao shi',校长:'xiao zhang',院长:'yuan zhang',班长:'ban zhang',
 组长:'zu zhang',部长:'bu zhang',店长:'dian zhang',厂长:'chang zhang',成长:'cheng zhang'
}).map(([word,sounds])=>[word,sounds.split(' ')]));
let readings;
function pronunciations(){
 if(!readings){
  readings=new Map();
  for(const [sound,characters] of Object.entries(groupedReadings))for(const ch of characters)readings.set(ch,sound);
 }
 return readings;
}
const compact=text=>String(text??'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
function forms(text,short=false){
 const syllables=[],initials=[],chars=Array.from(text),dictionary=pronunciations();
 for(let i=0;i<chars.length;i++){
  const pair=phrases.get(chars[i]+(chars[i+1]??''));
  if(pair){syllables.push(...pair);initials.push(...pair.map(s=>s[0]));i++;continue;}
  const sound=dictionary.get(chars[i]);
  syllables.push(sound??chars[i]);initials.push(sound?.[0]??chars[i]);
 }
 return [short?syllables.map(s=>s.slice(0,2)).join(' '):syllables.join(''),initials.join('')];
}
export function titleTerms(title){
 const literal=compact(title);
 return [...new Set([literal,...forms(literal)])].join('\n');
}
export function titleNeedles(query){
 const literal=compact(query),phonetic=literal.replace(/ü/g,'v');
 const mixed=/\p{Script=Han}/u.test(literal)&&/[a-z]/.test(literal);
 return [...new Set([literal,phonetic,...(mixed?[forms(phonetic)[0]]:[])])];
}
// A two-letter acronym may start a syllable, but must not match its middle
// (e.g. "AI" inside "kai"). Literal text, initials and longer fragments still work.
export const shortTitleQuery=term=>/^[a-z]{2}$/.test(term);
export function shortTitleMatch(title,term){
 const literal=compact(title);
 return literal.includes(term)||forms(literal,true).some(value=>value.includes(term));
}
const memo=new WeakMap();
export function titleMatches(job,needles){
 let row=memo.get(job);
 if(!row||row.title!==job.title){row={title:job.title,terms:titleTerms(job.title)};memo.set(job,row);}
 return needles.some(term=>row.terms.includes(term)&&(!shortTitleQuery(term)||shortTitleMatch(job.title,term)));
}
