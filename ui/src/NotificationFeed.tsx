import type {FeedEntry as Entry} from './notification-contract';
import {mountView} from './mount-rows';

type Glyphs = {bell:string;check:string;arrow:string};

interface Snapshot {
  active:Entry[];
  recent:Entry[];
  upcoming:Entry[] | null;
  unreadOnly:boolean;
  count:number;
  loaded:boolean;
  error:boolean;
  retry():void;
  back():void;
  more():void;
}

function Glyph({path}:{path:string}) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path}/></svg>;
}

function Row({item,icons,compact=false}:{item:Entry;icons:Glyphs;compact?:boolean}) {
  return <button type="button" className="notification-item" data-kind={item.type}
    data-status={item.status} data-unread={String(item.unread)} data-notification-id={item.id} onClick={item.open}>
    <span className="notification-kind"><Glyph path={item.glyph}/></span>
    <span className="notification-item-body">
      <span className="notification-meta"><span>{item.label}</span>{item.clock && <span>{item.clock}</span>}</span>
      <strong>{item.title}</strong>
      {!compact && <span className="notification-status" data-tone={item.tone}>
        {item.status==='completed' && <Glyph path={icons.check}/>}{item.phase}
      </span>}
      {!!item.detail && <span className="notification-detail">{item.detail}</span>}
      {!!item.total && <progress max={item.total} value={item.done} aria-label={item.title+'进度'}/>}
    </span>
    <span className="notification-arrow"><Glyph path={icons.arrow}/></span>
  </button>;
}

interface GroupProps {
  name:string;
  items:Entry[];
  icons:Glyphs;
  count?:number;
  back?():void;
}

function Group({name,items,icons,count=items.length,back}:GroupProps) {
  const goBack=back && <button type="button" className="notification-upcoming-back secondary"
    onClick={back}>返回通知</button>;
  if(!items.length) return goBack ?? null;
  const heading=<h3>{name}<span>{count}</span></h3>;
  return <section className="notification-group">
    {back ? <div className="return-title-row">{goBack}{heading}</div> : heading}
    {items.map(entry=><Row key={entry.id} item={entry} icons={icons}/>)}
  </section>;
}

function Feed({view,icons}:{view:Snapshot;icons:Glyphs}) {
  const {error,loaded,unreadOnly,recent,active,count,upcoming}=view;
  const empty=!error && !recent.length && (unreadOnly || !active.length);
  return <>
    {error && <button type="button" className="notification-retry secondary"
      onClick={view.retry}>通知未能刷新，点击重试</button>}
    {upcoming ? <Group name="接下来" items={upcoming} icons={icons} back={view.back}/> : <>
      {!unreadOnly && <Group name="正在进行" items={active} icons={icons}/>}
      <Group name={unreadOnly?'未读通知':'最近动态'} items={recent} count={count} icons={icons}/>
      {count>recent.length && <button type="button" className="notification-load-more secondary"
        onClick={view.more}>查看更多通知</button>}
      {empty && <div className="notification-empty">
        <span className="notification-empty-icon"><Glyph path={icons.bell}/></span>
        <p>{!loaded?'正在读取通知':unreadOnly?'没有未读通知':'暂无通知'}</p>
      </div>}
    </>}
  </>;
}

// The shell owns the dialog, scroll position and current focus. Replace only
// the surfaces whose snapshots changed, before focus restoration runs.
function createNotificationFeed(host:HTMLElement,preview:HTMLElement,icons:Glyphs) {
  let closeFeed:(()=>void)|undefined;
  let closePreview:(()=>void)|undefined;
  return {
    show(view:Snapshot) {
      closeFeed?.();
      closeFeed=mountView(host,<Feed view={view} icons={icons}/>);
    },
    preview(item:Entry) {
      closePreview?.();
      closePreview=mountView(preview,<Row item={item} icons={icons} compact/>);
    }
  };
}

type Categories = Record<import('./notification-contract').NotificationKind, [string,string,string]>;
type Icons = Glyphs & {close:string; settings:string; more:string};

function Panel({icons,kinds}:{icons:Icons;kinds:Categories}) {
  return <>
    <header className="notification-head">
      <span className="notification-mark"><Glyph path={icons.bell}/></span>
      <h2 id="notification-title">通知中心</h2>
      <button type="button" className="notification-settings-toggle secondary" aria-label="通知设置"
        title="通知设置" aria-pressed="false" aria-controls="notification-display-options">
        <Glyph path={icons.settings}/>
      </button>
      <button type="button" className="notification-close secondary" aria-label="关闭通知中心">
        <Glyph path={icons.close}/>
      </button>
    </header>
    <div className="notification-tools">
      <div className="notification-tabs" role="group" aria-label="筛选通知">
        <button type="button">全部</button><button type="button">未读</button>
      </div>
      <div className="notification-actions">
        <button type="button" className="notification-read-all">全部已读</button>
        <button type="button" className="notification-more secondary" aria-label="更多通知操作" title="更多通知操作">
          <Glyph path={icons.more}/>
        </button>
        <div className="notification-actions-menu">
          <button type="button">清理已读</button><button type="button">清理未读</button>
        </div>
      </div>
    </div>
    <div className="notification-content" tabIndex={0} role="region" aria-label="通知列表">
      <fieldset className="notification-preferences" hidden id="notification-display-options">
        <legend>显示哪些通知</legend>
        {Object.entries(kinds).map(([kind,[label]])=>
          <label key={kind} className="notification-preference">
            <span>{label}</span><input type="checkbox" data-kind={kind}/>
          </label>
        )}
        <p className="notification-settings-error" role="status"/>
      </fieldset>
      <div className="notification-feed"/>
    </div>
    <div className="notification-upcoming" role="region" hidden aria-labelledby="notification-upcoming-title">
      <div className="notification-upcoming-clip">
        <div className="notification-upcoming-inner">
          <header className="notification-upcoming-head">
            <h3 id="notification-upcoming-title">接下来</h3>
            <button type="button" className="notification-upcoming-more">查看全部</button>
          </header>
          <div className="notification-upcoming-preview"/>
        </div>
      </div>
    </div>
  </>;
}

// Mount once per document. Native dialog/popover state and the focused
// controls survive feed refreshes, including failed preference writes.
export function createNotificationPanel(icons:Icons,kinds:Categories) {
  const panel=document.createElement('dialog');
  panel.className='notification-panel';
  panel.id='notification-center';
  panel.setAttribute('aria-labelledby','notification-title');
  document.body.append(panel);
  mountView(panel,<Panel icons={icons} kinds={kinds}/>);
  function get<T extends HTMLElement=HTMLDivElement>(name:string) {
    const element=panel.querySelector<T>('.notification-'+name);
    if(!element)throw Error('Missing notification control '+name);
    return element;
  }
  const button=(name:string)=>get<HTMLButtonElement>(name);
  const feed=get('feed'),upcomingPreview=get('upcoming-preview');
  const options=get('actions-menu');
  const [clearRead,clearUnread]=options.querySelectorAll('button');
  const preferences=get<HTMLFieldSetElement>('preferences');
  return {
    panel,feed,upcomingPreview,preferences,options,clearRead,clearUnread,
    more:button('more'),mark:button('read-all'),close:button('close'),
    settingsButton:button('settings-toggle'),settingsError:get<HTMLParagraphElement>('settings-error'),
    actions:get('actions'),content:get('content'),
    tabs:Array.from(get('tabs').querySelectorAll('button')),
    switches:Array.from(preferences.querySelectorAll('input')),
    upcomingDock:get('upcoming'),upcomingMore:button('upcoming-more'),
    renderer:createNotificationFeed(feed,upcomingPreview,icons)
  };
}
