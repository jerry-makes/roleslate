const storageKey='career-notification-badge-v1';
export const notificationProfileKey='career-profile-local-key';

export function notificationProfile(){
 try{return localStorage.getItem(notificationProfileKey)??'';}catch{return '';}
}

export function readNotificationBadge(owner=notificationProfile()){
 if(!owner)return null;
 try{
  const saved=JSON.parse(sessionStorage.getItem(storageKey));
  return saved?.owner===owner&&Number.isSafeInteger(saved.count)&&saved.count>=0&&Number.isFinite(saved.observedAt)?saved:null;
 }catch{return null;}
}

function display(button,count){
 const badge=button.querySelector('.notification-count');
 const number=count>99?'99+':String(count??'');
 badge.textContent=number;badge.hidden=!count;
 badge.parentElement.style.setProperty('--notification-badge-digits',String(number.length));
 button.setAttribute('aria-label',count?'通知中心，'+count+' 条未读':'通知中心');
}

export function restoreNotificationBadge(button=document.getElementById('notification-toggle')){
 if(!button)return;
 const snapshot=readNotificationBadge();
 // Initial markup already represents zero unread. pagereveal also runs on
 // a new document: avoid two synchronous layouts for the same badge.
 const badge=button.querySelector('.notification-count'),count=snapshot?.count;
 if(badge.hidden===!count&&button.getAttribute('aria-label')===(count?'通知中心，'+count+' 条未读':'通知中心'))return;
 button.classList.add('notification-badge-restoring');
 display(button,snapshot?.count);
 // Settle the restored geometry before re-enabling transitions for real count changes.
 button.querySelector('.notification-count-seat').getBoundingClientRect();
 button.classList.remove('notification-badge-restoring');
}

export function confirmNotificationBadge(button,owner,count,observedAt){
 display(button,count);
 if(!owner)return;
 const saved=readNotificationBadge(owner);
 if(saved?.count===count&&saved.observedAt===observedAt)return;
 try{sessionStorage.setItem(storageKey,JSON.stringify({owner,count,observedAt}));}catch{}
}
