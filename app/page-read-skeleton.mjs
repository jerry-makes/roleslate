// @ts-check
// Decorative, data-free first-read shapes. Domain controllers still own readiness.
const bar = (size = 'medium', extra = '') => `<span class="skeleton-shape skeleton-bar skeleton-${size} ${extra}"></span>`;
const lines = () => `<div class="skeleton-lines">${bar('medium')}${bar('long')}</div>`;
const row = () => `<div class="skeleton-row"><span class="skeleton-shape skeleton-avatar"></span>${lines()}${bar('short', 'skeleton-row-end')}</div>`;
const rows = (count = 5) => `<div class="skeleton-rows">${Array.from({length:count}, row).join('')}</div>`;
/** @param {string} content */
const panel = content => `<div class="skeleton-panel">${content}</div>`;
const toolbar = () => `<div class="skeleton-toolbar">${bar('medium')}${bar('short', 'skeleton-control')}</div>`;
const field = () => `<div class="skeleton-field">${bar('short')}${bar('full', 'skeleton-input')}</div>`;
const editor = () => panel(`${bar('medium')}<div class="skeleton-field">${bar('short')}<div class="skeleton-shape skeleton-textarea"></div></div>`);

const layouts = {
 home: () => `${toolbar()}<div class="skeleton-stats">${Array.from({length:3},()=>panel(`${bar('short')}${bar('medium')}`)).join('')}</div><div class="skeleton-columns">${panel(`${bar('medium')}${rows(4)}`)}${panel(`${bar('medium')}${rows(4)}`)}</div>`,
 pool: () => toolbar()+panel('<div class="skeleton-filters">'+bar('long','skeleton-control')+bar('short','skeleton-control')+'</div>')+
   '<div class="skeleton-pool-cards">'+Array.from({length:6},()=>panel(bar('long')+bar('medium')+bar('short'))).join('')+'</div>',
 library: () => toolbar()+'<div class="skeleton-filters">'+bar('short')+bar('short')+bar('short')+'</div>'+panel(rows(5)),
 list: () => `${toolbar()}<div class="skeleton-filters">${bar('short')}${bar('short')}${bar('short')}</div>${panel(rows(6))}`,
 mail: () => `${toolbar()}<div class="skeleton-mail-columns">${panel(rows(6))}${panel(`${bar('long')}${bar('medium')}<div class="skeleton-paragraph">${Array.from({length:6},(_,i)=>bar(i%3===2?'medium':'full')).join('')}</div>`)}</div>`,
 settings: () => `<div class="skeleton-settings-columns"><div class="skeleton-index">${Array.from({length:4},()=>bar('long','skeleton-control')).join('')}</div>${panel(`${bar('medium')}${field()}${field()}${field()}${toolbar()}`)}</div>`,
 editor: () => `${toolbar()}<div class="skeleton-columns">${editor()}${editor()}</div>`,
 document: () => `${toolbar()}<div class="skeleton-document-columns">${panel(`${bar('medium')}${field()}${field()}${field()}`)}${panel(`<div class="skeleton-paper">${bar('medium')}<div class="skeleton-paragraph">${Array.from({length:7},(_,i)=>bar(i%3===2?'medium':'full')).join('')}</div></div>`)}</div>`,
 calendar: () => `${toolbar()}<div class="skeleton-calendar-columns">${panel(`<div class="skeleton-calendar">${Array.from({length:35},()=>'<span class="skeleton-shape skeleton-day"></span>').join('')}</div>`)}${panel(`${bar('medium')}${rows(3)}`)}</div>`,
 chat: () => `<div class="skeleton-chat"><div class="assistant-skeleton-history">${toolbar()}${bar('full','skeleton-control')}${rows(6)}</div><div class="assistant-skeleton-main">${toolbar()}<div class="assistant-skeleton-messages">${panel(`${row()}<div class="skeleton-paragraph">${bar('full')}${bar('long')}${bar('medium')}</div>`)}</div><div class="assistant-skeleton-compose"><div class="skeleton-shape skeleton-chat-input"></div></div></div></div>`,
};
/** @type {Record<string,keyof typeof layouts>} */
const routeLayouts = {
 '/':'home', '/mailbox':'mail', '/settings':'settings', '/profile':'settings',
 '/analysis':'editor', '/workspace':'editor', '/roles':'editor',
 '/opportunities':'pool','/resumes':'library',
 '/resume':'document', '/preparation':'document', '/organizer':'calendar', '/assistant':'chat',
};

/** @param {string} route */
export function pageReadSkeleton(route) {
 const layout = routeLayouts[route] ?? 'list';
 return `<div id="page-read-indicator" class="page-read-indicator" data-skeleton-layout="${layout}" role="status" aria-label="正在读取页面" hidden><div class="page-skeleton" aria-hidden="true">${layouts[layout]()}</div><span class="page-read-recovery" hidden><span>页面仍在读取</span><a href="" class="ui-action-link secondary">重新读取</a></span></div>`;
}
