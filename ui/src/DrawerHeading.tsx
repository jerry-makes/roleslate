import {createRef} from 'react';
import {mountView} from './mount-rows';
import type {DrawerOptions} from '../drawer-contract';

type Action=DrawerOptions['headerAction'];

// The header is created once. Native panel owners can then insert their own
// navigation, history metadata or note tools without remounting the controls.
export function mountDrawerHeading(header:HTMLDivElement,title:string,action:Action,requestClose:()=>void) {
  const heading=createRef<HTMLHeadingElement>();
  const badge=createRef<HTMLParagraphElement>();
  const close=createRef<HTMLButtonElement>();
  const extra=createRef<HTMLButtonElement>();
  const titleId='drawer-'+crypto.randomUUID();
  const contextId='drawer-context-'+crypto.randomUUID();
  const unmount=mountView(header,<>
    <div className="drawer-title-copy">
      <h2 tabIndex={-1} id={titleId} ref={heading}>{title}</h2>
      <p className="drawer-object-context" id={contextId} hidden ref={badge} />
    </div>
    {action && <button type="button" className="secondary" ref={extra}>{action.label}</button>}
    <button type="button" className="secondary drawer-close" aria-label="关闭" title="关闭" ref={close}>
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    </button>
  </>);
  // Keep native listener order and this/return-value semantics, including
  // panels that replace the close handler after constructing the drawer.
  close.current!.onclick=requestClose;
  if(action)extra.current!.onclick=action.run;
  return {heading:heading.current!,badge:badge.current!,actionsStart:extra.current??close.current!,unmount};
}
