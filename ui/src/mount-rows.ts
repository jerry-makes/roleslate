import type {ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

// Native panels still measure scroll ranges and restore focus in the same
// task. Commit the rows before handing the host back to the panel controller.
export function mountView(host: HTMLElement, content: ReactNode) {
  const root = createRoot(host);
  flushSync(() => root.render(content));
  return () => root.unmount();
}

export function mountRows<T>(host: HTMLElement, items: readonly T[], renderRow: (item: T, index: number) => ReactNode) {
  return mountView(host, items.map(renderRow));
}
