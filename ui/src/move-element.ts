// Preserve focused inputs when reordering existing children on supported engines.
export function moveElement(list: HTMLElement | DocumentFragment, row: HTMLElement, next: Element | null) {
  if ('moveBefore' in list && typeof list.moveBefore === 'function') list.moveBefore(row, next);
  else list.insertBefore(row, next);
}
