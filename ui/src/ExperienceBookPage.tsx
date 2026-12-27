import {DirectoryIcon} from './ExperienceDirectory';
import {mountView} from './mount-rows';

type BookPage =
  | {screen: 'home' | 'archive' | 'basics' | 'record' | 'sources' | 'organizations'}
  | {screen: 'edit'; existing: boolean; discard: boolean};

const headings = {
  home: '经历记录',
  archive: '档案',
  basics: '基本资料',
  record: '经历详情',
  sources: '原始资料',
  organizations: '整理记录'
};

function BookHeader({page}: {page: BookPage}) {
  const {screen} = page;
  const archive = screen === 'sources' || screen === 'organizations';
  const back = archive ? '返回档案' : '返回经历列表';
  const title = page.screen === 'edit'
    ? (page.existing ? '编辑经历' : '新增经历')
    : headings[page.screen];

  return <header className="book-head">
    <div>
      {screen !== 'home' && screen !== 'archive' &&
        <button type="button" className="book-back" data-book-action={archive ? 'archive' : 'home'}
          aria-label={back} title={back}>
          <DirectoryIcon name="back"/><span>{back}</span>
        </button>}
      <h2>{title}</h2>
    </div>
    <div className="book-head-actions">
      {screen === 'home' && <>
        <button type="button" className="" data-book-action="manual">手动填写</button>
        <button type="button" className="" data-book-action="add" data-book-add="">AI 整理</button>
        <button type="button" className="" data-book-action="import">导入资料</button>
        <button type="button" className="" data-book-action="basics">基本资料</button>
      </>}
      {screen === 'basics' &&
        <button type="button" className="" data-book-action="edit-basic">编辑个人资料</button>}
    </div>
  </header>;
}

function BookFooter({page}: {page: BookPage}) {
  if (page.screen === 'record') {
    return <footer className="book-footer">
      <div className="book-footer-start">
        <button type="button" className="danger" data-book-action="delete">删除经历</button>
      </div>
      <button type="button" className="secondary" data-book-action="edit">编辑经历</button>
    </footer>;
  }
  if (page.screen !== 'edit') return null;
  return <footer className="book-footer">
    {page.discard && <button type="button" className="" data-book-action="discard-manual">舍弃草稿</button>}
    <button type="button" className="" data-book-action="cancel-edit">取消</button>
    <button type="button" className="primary" data-book-action="save">保存经历</button>
  </footer>;
}

// The current screen owns the editor or list mounted inside these hosts.
// Unmount it before replacing the surrounding page, including toolbar portals.
export function mountBookPage(root: HTMLElement, page: BookPage) {
  return mountView(root, <>
    <BookHeader page={page}/>
    <div className="book-body">
      {page.screen === 'sources' && <article className="book-sheet"/>}
      {page.screen === 'organizations' && <article className="book-sheet book-organization-history"/>}
      {page.screen === 'edit' && <>
        <form className="book-editor"/>
        <p className="book-error" role="alert"/>
      </>}
    </div>
    <BookFooter page={page}/>
  </>);
}

export function mountRecycleDialog(dialog: HTMLDialogElement) {
  return mountView(dialog, <>
    <header className="dialog-head">
      <h2 tabIndex={-1} ref={heading=>{if(heading)heading.autofocus=true;}}>经历回收站</h2>
      <button type="button" className="secondary"/>
    </header>
    <div className="dialog-body">
      <div className="book-recycle-list"/>
      <p className="form-error" role="alert"/>
    </div>
  </>);
}
