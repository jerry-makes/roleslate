import {createRef} from 'react';
import {mountView} from './mount-rows';

type OpenDateCalendar = typeof import('../../app/public/date-calendar.mjs').openDateCalendar;
type Crop = {x: number; y: number; w: number; h: number};
type Grab = {
  id: number; x: number; y: number; scaleX: number; scaleY: number;
  base: Crop; handle: string;
};
type PhotoTools = {
  imageCanvas(data: Uint8Array): Promise<HTMLCanvasElement>;
  avatarData(canvas: HTMLCanvasElement, crop: Crop): string;
  removeSurface(dialog: HTMLDialogElement): Promise<unknown>;
};

// Bound synchronously by ResumeFields while it commits the hidden input.
// A separate root here would defer the trigger until after the readonly setter.
export function createMonthPicker(openDateCalendar: OpenDateCalendar) {
  return function monthPicker(field: HTMLInputElement, label: string, readonly: boolean) {
    field.hidden = true;
    const holder = document.createElement('span');
    field.parentElement!.append(holder);
    holder.className = 'resume-month-control';
    const trigger = document.createElement('button');
    holder.append(trigger);
    trigger.type = 'button';
    trigger.onclick = open;
    trigger.className = 'resume-month-trigger';
    trigger.setAttribute('aria-label', label);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.disabled = readonly;
    const paint = () => {
      trigger.textContent = field.value || '选择年月';
      trigger.classList.toggle('is-empty', !field.value);
    };
    paint();
    let locked = false;
    Object.defineProperty(field, 'readOnly', {
      get: () => locked,
      set: value => {
        locked = !!value;
        trigger.disabled = locked || readonly;
      },
    });
    function open() {
      if (locked || readonly) return;
      openDateCalendar(trigger, {
        label, kind: 'month', value: field.value, ongoing: /结束/.test(label),
        onCommit: value => {
          if (value === field.value) return;
          field.value = value;
          (field as HTMLInputElement & {oninput(): void}).oninput();
          paint();
        },
      });
    }
    return trigger;
  };
}

const directions = {
  nw: '左上角', n: '上边', ne: '右上角', e: '右边',
  se: '右下角', s: '下边', sw: '左下角', w: '左边',
};

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

function adjust(source: HTMLCanvasElement, base: Crop, dx: number, dy: number, handle: string) {
  const min = Math.min(16, source.width / 4, source.height / 4);
  if (!handle) return {
    x: clamp(base.x + dx, 0, source.width - base.w),
    y: clamp(base.y + dy, 0, source.height - base.h),
    w: base.w, h: base.h,
  };
  let left = base.x, top = base.y, right = left + base.w, bottom = top + base.h;
  if (handle.includes('w')) left = clamp(left + dx, 0, right - min);
  if (handle.includes('e')) right = clamp(right + dx, left + min, source.width);
  if (handle.includes('n')) top = clamp(top + dy, 0, bottom - min);
  if (handle.includes('s')) bottom = clamp(bottom + dy, top + min, source.height);
  return {x: left, y: top, w: right - left, h: bottom - top};
}

function mountCrop(dialog: HTMLDialogElement) {
  const status = createRef<HTMLParagraphElement>();
  const stage = createRef<HTMLDivElement>();
  const canvas = createRef<HTMLCanvasElement>();
  const box = createRef<HTMLDivElement>();
  const cancel = createRef<HTMLButtonElement>();
  const done = createRef<HTMLButtonElement>();
  const unmount = mountView(dialog, <>
    <h2>裁剪照片</h2>
    <p ref={status} role="status">拖动选框移动，拖动边角调整范围。</p>
    <div className="resume-crop-stage" ref={stage}>
      <canvas ref={canvas}/>
      <div ref={box} className="resume-crop-box" tabIndex={0} aria-label="移动裁剪框，可使用方向键" hidden>
        {Object.entries(directions).map(([key, label]) =>
          <button type="button" key={key} className="resume-crop-handle"
            data-handle={key} aria-label={'调整' + label}/>)}
      </div>
    </div>
    <footer>
      <button type="button" ref={cancel}>取消</button>
      <button type="button" ref={done} className="primary" disabled>完成裁剪</button>
    </footer>
  </>);
  return {
    status: status.current!, stage: stage.current!, box: box.current!, canvas: canvas.current!,
    cancel: cancel.current!, done: done.current!, unmount,
  };
}

export function createPhotoCropper({imageCanvas, avatarData, removeSurface}: PhotoTools) {
  return function cropResumePhoto(file: File) {
    return new Promise<string | null>(resolve => {
      const opener = document.activeElement as HTMLElement | null;
      const dialog = document.createElement('dialog');
      document.body.append(dialog);
      dialog.className = 'resume-upload-crop';
      dialog.setAttribute('aria-label', '裁剪简历照片');
      const {status, stage, box, canvas, cancel, done, unmount} = mountCrop(dialog);
      let source: HTMLCanvasElement, crop: Crop, result: string | null = null, start: Grab | null = null;
      cancel.onclick = () => dialog.close();
      done.onclick = () => {
        try {
          result = avatarData(source, crop);
          dialog.close();
        } catch {
          status.textContent = '选区无法生成照片，请调整范围后重试。';
        }
      };
      function paint() {
        if (!source || !crop) return;
        const ratios = {
          left: crop.x / source.width, top: crop.y / source.height,
          width: crop.w / source.width, height: crop.h / source.height,
        };
        for (const key of Object.keys(ratios) as (keyof typeof ratios)[]) {
          box.style[key] = ratios[key] * 100 + '%';
        }
      }
      stage.onpointerdown = event => {
        const target = event.target as HTMLElement;
        if (!source || !target.closest('.resume-crop-box') || event.button !== 0) return;
        event.preventDefault();
        const rect = stage.getBoundingClientRect();
        start = {
          id: event.pointerId, x: event.clientX, y: event.clientY,
          scaleX: source.width / rect.width, scaleY: source.height / rect.height,
          base: {...crop}, handle: target.dataset.handle ?? '',
        };
        stage.setPointerCapture(event.pointerId);
      };
      stage.onpointermove = event => {
        if (!start || start.id !== event.pointerId) return;
        crop = adjust(source, start.base, (event.clientX - start.x) * start.scaleX,
          (event.clientY - start.y) * start.scaleY, start.handle);
        paint();
      };
      stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = () => { start = null; };
      box.onkeydown = event => {
        const delta = {ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1]}[event.key];
        if (!delta || !source) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        crop = adjust(source, crop, delta[0] * step, delta[1] * step, (event.target as HTMLElement).dataset.handle ?? '');
        paint();
      };
      dialog.addEventListener('close', () => {
        if (source) source.width = source.height = 1;
        void removeSurface(dialog).then(removed => {
          if (removed) canvas.width = canvas.height = 1;
          unmount();
        });
        if (opener?.isConnected) opener.focus({preventScroll:true});
        resolve(result);
      }, {once:true});
      dialog.showModal();
      void (async () => {
        try {
          if (file.size > 8 * 1024 * 1024) throw Error('large');
          const data = new Uint8Array(await file.arrayBuffer());
          const image = await imageCanvas(data);
          if (!dialog.open) { image.width = image.height = 1; return; }
          source = image;
          canvas.width = image.width;
          canvas.height = image.height;
          canvas.getContext('2d')!.drawImage(image, 0, 0);
          stage.style.width = 'min(100%, ' + Math.min(540, 360 * image.width / image.height) + 'px)';
          stage.style.aspectRatio = image.width + '/' + image.height;
          crop = {x:image.width * .1, y:image.height * .1, w:image.width * .8, h:image.height * .8};
          box.hidden = false;
          paint();
          done.disabled = false;
        } catch (error) {
          if (dialog.open) {
            status.role = 'alert';
            status.textContent = (error as Error).message === 'large'
              ? '图片超过 8MB，请选择较小的照片。'
              : '图片无法读取，请选择有效的 PNG 或 JPEG 照片。';
          }
        }
      })();
    });
  };
}
