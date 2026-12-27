import {createRef} from 'react';
import {createPortal} from 'react-dom';
import {mountView} from './mount-rows';

interface Session {
  count:number;
  configured:boolean;
  picking:boolean;
  localOnly?:boolean;
  canManage:boolean;
  legacy:boolean;
  guide():void;
  add():void;
  importLegacy():void;
  empty():HTMLElement;
}

// The shared empty-state helper owns its icon and accessibility structure.
// React supplies the same action in the header or in the helper's action slot.
export function mountConnections(panel:HTMLElement,session:Session) {
  const {configured,picking,count}=session;
  const form=createRef<HTMLFormElement>();
  const mainGroup=createRef<HTMLDivElement>(),searchGroup=createRef<HTMLDivElement>();
  const currentFields=createRef<HTMLDivElement>(),capability=createRef<HTMLSpanElement>();
  const list=createRef<HTMLElement>(),detail=createRef<HTMLElement>(),rows=createRef<HTMLDivElement>();
  const empty=configured?null:session.empty();
  const add=!session.localOnly&&!picking?<button type="button" data-write="" disabled={!session.canManage}
    className={configured?'secondary small ai-setup-add':'primary ai-setup-add'}
    onClick={session.add}>{configured?'＋ 添加连接':'添加连接'}</button>:null;
  const guide=picking?null:<button type="button" className="secondary small" onClick={session.guide}>配置教程</button>;
  const hasSearch=configured&&!picking;
  const release=mountView(panel,<form ref={form} className="ai-setup ai-config-connections" autoComplete="off">
    <section className="ai-config-panel ai-config-current">
      <div ref={currentFields} className="ai-config-current-fields">
        <div ref={mainGroup} className="ai-config-model-group">
          <div className="ai-config-current-top">
            <header className="ai-config-current-heading">
              <h2>当前模型</h2>
              <span ref={capability} className="capability-result" role="status"/>
            </header>
            {!hasSearch&&guide}
          </div>
          {!configured&&<label className="ai-config-field">
            <span className="sr-only">当前模型</span>
            <select name="modelId" disabled><option value="">请先添加连接</option></select>
          </label>}
        </div>
      </div>
      {hasSearch&&<div ref={searchGroup} className="ai-config-model-group ai-config-search-group">
        <div className="ai-config-current-top"><h2>搜索模型</h2>{guide}</div>
      </div>}
    </section>
    <section ref={list} className={configured?'ai-config-panel ai-config-service-list':'ai-config-service-empty'}>
      {configured&&<header className="ai-config-section-head"><h2>连接 {count}</h2>{add}</header>}
      {empty&&add&&createPortal(add,empty.querySelector('.ui-empty-actions')!)}
      {configured&&<div className="ai-config-service-rows" ref={rows}/>}
      {session.legacy&&<div className="ai-config-legacy">
        <span>原有本机配置</span>
        <button type="button" data-write="" className="secondary small" onClick={session.importLegacy}>接入主配置</button>
      </div>}
    </section>
    {configured&&<section className="ai-config-panel ai-config-service-detail" ref={detail}/>}
  </form>);
  if(empty){
    list.current!.prepend(empty);
    form.current!.onsubmit=e=>e.preventDefault();
  }
  return {
    form:form.current!,currentFields:currentFields.current!,mainGroup:mainGroup.current!,
    capability:capability.current!,searchGroup:searchGroup.current,
    rows:rows.current,detail:detail.current,release
  };
}
