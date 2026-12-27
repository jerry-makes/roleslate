import {memo, useLayoutEffect, useRef} from 'react';
import {categoryLabels} from '../../app/mail-categories.mjs';

export interface CategoryView {
  host: HTMLElement;
  name: string;
  pending: boolean;
  status: string;
  tone: string;
  pasted: boolean;
  correctedKind?: string;
  markWrite(button: HTMLButtonElement): void;
  close(box: HTMLElement): void;
  save(kind: string, button: HTMLButtonElement): Promise<void>;
}

// Highlighting a quote in the same letter must not reset an open editor.
export const MailTags = memo(function MailTags({view}:{view:CategoryView}) {
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLSelectElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const trigger = opener.current!;
    const box = dialog.current!;
    const select = field.current!;
    trigger.popoverTargetElement = box;
    select.value = view.correctedKind || 'auto';
    view.markWrite(confirm.current!);
    const reset = (event:ToggleEvent) => {
      const opening = event.newState === 'open';
      trigger.setAttribute('aria-expanded',String(opening));
      if (opening) {
        select.value = view.correctedKind || 'auto';
        // The shared combobox follows the original select's input event.
        select.dispatchEvent(new Event('input'));
      }
    };
    const focus = () => {
      if (box.matches(':popover-open')) select.focus({preventScroll:true});
    };
    box.addEventListener('beforetoggle',reset);
    box.addEventListener('toggle',focus);
    return () => {
      box.removeEventListener('beforetoggle',reset);
      box.removeEventListener('toggle',focus);
    };
  },[view]);

  return <>
    <span className={'mail-status ' + (view.pending ? 'pending' : 'type')}>{view.name}</span>
    <span className={'mail-status ' + view.tone}>{view.status}</span>
    {view.pasted && <span className="mail-status quiet">手动粘贴</span>}
    <button className="workbench-text-link mail-edit-category" type="button" ref={opener}
      data-control-key="correct-mail" aria-expanded="false" aria-label="更正分类">更正分类</button>
    <div className="mail-classification" popover="manual" role="dialog" aria-label="更正分类" ref={dialog}>
      <select ref={field} aria-label="邮件类别">
        {Object.entries(categoryLabels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <div className="mail-classification-actions">
        <button type="button" className="primary" ref={confirm} aria-label="确认分类"
          onClick={e => void view.save(field.current!.value,e.currentTarget)}>确认分类</button>
        <button type="button" className="secondary mail-quiet" aria-label="取消"
          onClick={() => view.close(dialog.current!)}>取消</button>
      </div>
    </div>
  </>;
});
