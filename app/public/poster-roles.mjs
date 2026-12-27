// @ts-check
// Only propose short, self-contained occupational labels. The reviewed text remains editable.
/** @param {string} text */
export function posterRoleSuggestions(text){
 /** @type {Map<string,boolean>} */
 const roles=new Map();
 for(const line of text.split(/\r?\n/)){
  const compact=line.trim().replace(/(?<=\p{Script=Han})[ \u3000]+(?=\p{Script=Han})/gu,'');
  const names=compact.replace(/^(?:招聘岗位|招聘职位|开放岗位)[：:]\s*/u,'').split(/\s*[/／、|｜]\s*/u);
  if(!names.every(name=>/^[\p{Script=Han}A-Za-z0-9+# -]{1,32}(?:工程师|设计师|分析师|研究员|经理|专员|实习生)$/u.test(name)
    && !/^(?:负责|岗位职责|任职要求|熟悉|参与|协助)/u.test(name)))continue;
  for(const name of names)roles.set(name,true);
 }
 return [...roles.keys()];
}
