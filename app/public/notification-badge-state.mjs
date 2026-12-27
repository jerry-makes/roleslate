// @ts-check
const storageKey='career-notification-badge-v1';
export const notificationProfileKey='career-profile-local-key';

/** @param {unknown} id @returns {id is string} */
export const validNotificationId=id=>typeof id==='string'&&id.length<=240&&/^(?:reply|pool|calendar|run|mail|search|local-sync):[^\u0000-\u001f]+$/.test(id);

export function notificationProfile(){
 try{return localStorage.getItem(notificationProfileKey)??'';}catch{return '';}
}

/** @param {string} key @param {string} owner @returns {Record<string,unknown>|null} */
export function readTabSnapshot(key,owner){
 if(!owner)return null;
 try{
  const saved=JSON.parse(sessionStorage.getItem(key)??'null');
  return saved?.owner===owner?saved:null;
 }catch{return null;}
}

/** @returns {{owner:string;count:number;observedAt:number}|null} */
export function readNotificationBadge(owner=notificationProfile()){
 const saved=readTabSnapshot(storageKey,owner);
 if(!saved||typeof saved.count!=='number'||!Number.isSafeInteger(saved.count)||saved.count<0||
    typeof saved.observedAt!=='number'||!Number.isFinite(saved.observedAt))return null;
 return /** @type {{owner:string;count:number;observedAt:number}} */(saved);
}

/** @param {HTMLElement} button */
function countBadge(button){
 return /** @type {HTMLElement} */(button.querySelector('.notification-count'));
}

/** @param {HTMLElement} button @param {number|undefined} count */
function display(button,count){
 const badge=countBadge(button);
 const number=(count??0)>99?'99+':String(count??'');
 badge.textContent=number;badge.hidden=!count;
 /** @type {HTMLElement} */(badge.parentElement).style.setProperty('--notification-badge-digits',String(number.length));
 button.setAttribute('aria-label',count?'通知中心，'+count+' 条未读':'通知中心');
}

export function restoreNotificationBadge(button=document.getElementById('notification-toggle')){
 if(!button)return;
 const snapshot=readNotificationBadge();
 // Initial markup already represents zero unread. pagereveal also runs on
 // a new document: avoid two synchronous layouts for the same badge.
 const badge=countBadge(button),count=snapshot?.count;
 if(badge.hidden===!count&&button.getAttribute('aria-label')===(count?'通知中心，'+count+' 条未读':'通知中心'))return;
 button.classList.add('notification-badge-restoring');
 display(button,snapshot?.count);
 // Settle the restored geometry before re-enabling transitions for real count changes.
 /** @type {Element} */(button.querySelector('.notification-count-seat')).getBoundingClientRect();
 button.classList.remove('notification-badge-restoring');
}

/** @param {HTMLElement} button @param {string} owner @param {number} count @param {number} observedAt */
export function confirmNotificationBadge(button,owner,count,observedAt){
 display(button,count);
 if(!owner)return;
 const saved=readNotificationBadge(owner);
 if(saved?.count===count&&saved.observedAt===observedAt)return;
 try{sessionStorage.setItem(storageKey,JSON.stringify({owner,count,observedAt}));}catch{}
}
