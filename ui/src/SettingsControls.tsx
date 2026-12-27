import {useLayoutEffect, useRef} from 'react';
import type {ComponentPropsWithoutRef, ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

export function createPanel(target: HTMLElement) {
  const root = createRoot(target);
  // The settings host measures the panel and restores focus in the first frame.
  window.addEventListener('pagehide', event => {
    if (!event.persisted) root.unmount();
  });
  return (view: ReactNode) => flushSync(() => root.render(view));
}

export function mountPanel(target: HTMLElement, view: ReactNode) {
  createPanel(target)(view);
}

export function Icon({path}: {path: string}) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={path}/></svg>;
}

export function Panel({title, busy, children}: {
  title: string; busy?: boolean; children: ReactNode;
}) {
  return <section className="settings-panel">
    <header className="settings-panel-head"><h2>{title}</h2></header>
    <div className="settings-panel-body" aria-busy={busy || undefined}>{children}</div>
  </section>;
}

export function Entry({title, icon, next, children, ...props}: {
  title: string; icon: string; next: string;
} & ComponentPropsWithoutRef<'button'>) {
  return <button {...props} type="button" className="settings-entry">
    <Icon path={icon}/><span>{title}</span>{children}<Icon path={next}/>
  </button>;
}

export function Row({id, title, className, icon, description, toggle, children}: {
  id?: string; className?: string; title: string; icon?: string; description?: ReactNode;
  toggle?: boolean; children: ReactNode;
}) {
  return <div id={id} className={['settings-row', className, toggle && 'settings-switch-row'].filter(Boolean).join(' ')}>
    {icon && <Icon path={icon}/>}
    <div className="settings-row-copy"><h3>{title}</h3>{description}</div>
    <div className="settings-row-control">{children}</div>
  </div>;
}

export function SwitchRow({host, title, icon, checked, disabled, change}: {
  host: {bindSwitch(target: HTMLButtonElement): void};
  title: string; icon?: string; checked?: boolean; disabled?: boolean; change(): void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => host.bindSwitch(button.current!), [host]);
  return <Row title={title} icon={icon} toggle>
    <button ref={button} type="button" role="switch" aria-label={title} disabled={disabled}
      className={checked ? 'switch on' : 'switch'} aria-checked={checked} onClick={change}/>
  </Row>;
}
