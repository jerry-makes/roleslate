import {mountView} from './mount-rows';

// Only the board mounts once. Search composition, roving focus and the two
// scroll containers outlive the changing result sets.
export function mountJobBoard(host:HTMLElement,initialSearch:string) {
  let stages!:HTMLElement,search!:HTMLInputElement,records!:HTMLDivElement;
  let lists!:HTMLDivElement,detail!:HTMLElement;
  mountView(host,<>
    <div className="managed-job-filters">
      <nav className="round2-job-stages" aria-label="岗位进度分类"
        ref={node=>{if(node)stages=node;}}/>
      <div className="time-tools">
        <label className="time-search">
          <span className="visually-hidden">搜索岗位或公司</span>
          <input type="search" placeholder="搜索岗位或公司" aria-label="搜索岗位或公司"
            ref={node=>{if(node)search=node;}}/>
        </label>
        <nav className="managed-job-navigation" aria-label="岗位相关页面">
          <a className="ui-action-link secondary" href="/opportunities">岗位池</a>
          <a className="ui-action-link secondary" href="/organizer">查看日程</a>
        </nav>
      </div>
    </div>
    <div className="density-split managed-job-records" ref={node=>{if(node)records=node;}}>
      <section className="density-master" aria-label="岗位列表">
        <div className="time-job-lists" role="toolbar" aria-label="岗位列表"
          aria-orientation="vertical" ref={node=>{if(node)lists=node;}}/>
      </section>
      <aside className="density-detail" aria-label="选中岗位工作区"
        ref={node=>{if(node)detail=node;}}/>
    </div>
  </>);
  // Assign the live property without changing the input's reset value.
  search.value=initialSearch;
  return {stages,search,records,lists,detail};
}
