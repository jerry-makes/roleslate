import {useLayoutEffect, useRef} from 'react';

export interface ResumePhotoProps {
  panel: HTMLElement;
  src?: string;
  placeholder(host: HTMLDivElement | null): void;
  independent: boolean;
  readonly: boolean;
  crop(file: File): Promise<string | null | undefined>;
  markInput(): void;
  apply(value: string): void;
  popover(anchor: HTMLElement, menu: HTMLElement, options: {
    width: number; above: boolean; sideMenu: boolean;
  }): {show(): void; hide(): void};
}

export function ResumePhoto({
  panel, src, placeholder, independent, readonly, crop, markInput, apply, popover,
}: ResumePhotoProps) {
  const image = useRef<HTMLImageElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const editable = !!src && independent && !readonly;

  useLayoutEffect(() => {
    const anchor = image.current;
    const menu = options.current;
    const action = remove.current;
    if (!anchor || !menu || !action) return;
    const controller = popover(anchor, menu, {width: 144, above: false, sideMenu: true});

    // The existing popover owns Escape, arrow keys and focus restoration.
    const open = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      anchor.focus({preventScroll: true});
      if (!menu.matches(':popover-open')) controller.show();
      action.focus({preventScroll: true});
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10') ||
          event.key === 'Enter' || event.key === ' ') open(event);
    };
    const clear = () => {
      controller.hide();
      apply('');
    };
    panel.addEventListener('contextmenu', open);
    anchor.addEventListener('keydown', keys);
    action.addEventListener('click', clear);
    return () => {
      panel.removeEventListener('contextmenu', open);
      anchor.removeEventListener('keydown', keys);
      action.removeEventListener('click', clear);
    };
  }, [panel, editable, apply, popover]);

  async function select(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const value = await crop(file);
    if (value && input.isConnected && panel.isConnected) apply(value);
  }

  return <>
    {src
      ? <img ref={image} className="resume-photo-thumb" src={src} alt="当前简历照片"
          {...(editable ? {tabIndex: 0, draggable: false, title: '右键打开照片选项'} : {})}/>
      : <div className="resume-photo-thumb resume-photo-placeholder" aria-label="未上传照片"
          ref={placeholder}/>}
    <label className="resume-upload-button">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 18H5a4 4 0 0 1-1-7.9A7 7 0 0 1 17 8a5 5 0 0 1 2 10h-2M12 21V11m-4 4 4-4 4 4"/>
      </svg>
      {src ? '更换照片' : '上传照片'}
      <input type="file" accept="image/png,image/jpeg" aria-label="上传简历照片" disabled={readonly}
        onInput={markInput} onChange={event => void select(event.currentTarget)}/>
    </label>
    {editable && <div ref={options} className="resume-photo-menu">
      <button ref={remove} type="button" className="secondary">删除照片</button>
    </div>}
  </>;
}
