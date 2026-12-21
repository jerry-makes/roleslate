// Jobs saved before external catalogs used a provider-specific metadata key.
export const indexRecord=item=>item.indexRecord??item.ruyuejian;

export function showLinks(container,job,name){
  const node=(type,text,cls='')=>Object.assign(document.createElement(type),{textContent:text,className:cls});
  const details=node('details','','index-links');
  const summary=node('summary','查看网址');
  details.append(summary);
  for(const [label,href] of [[job.listingOnly?'招聘官网列表':'招聘官网',job.officialUrl],[name+'详情',job.siteUrl]]){
    const line=node('div',label+'　','index-url');
    if(href)line.append(node('span',href));
    else line.append('未提供可核对的网址');
    details.append(line);
  }
  container.append(details);
}
