import {createRef} from 'react';
import {mountView} from './mount-rows';
import type {ImportKind} from './ImportFiles';

type Crop = {x: number; y: number; w: number; h: number};
type Point = Pick<Crop, 'x'|'y'>;
type Drag = {from: Point; original: Crop|null; move: boolean|null; id: number};
type Pdf = typeof import('/pdfjs/pdf.mjs');
type DocumentTask = ReturnType<Pdf['getDocument']>;
type Profile = {revision: number; personalInformation?: Record<string,unknown> & {photo?: string}};

export interface PortraitOptions {
  bytes: ArrayBuffer;
  kind: NonNullable<ImportKind>;
  api: {
    (path: '/api/profile'): Promise<{profile: Profile}>;
    (path: '/api/profile/edit', edit: {
      operation: 'set_personal_information'; expected_revision: number;
      data: Record<string,unknown> & {photo: string};
    }): Promise<unknown>;
  };
  onSaved?(photo: string): void;
}

interface PhotoServices {
  extractDocxImages(bytes: ArrayBuffer): Promise<{images: {data: Uint8Array}[]; skipped: number}>;
  imageCanvas(data: Uint8Array): Promise<HTMLCanvasElement>;
  avatarData(canvas: HTMLCanvasElement, crop: Crop): string;
  loadPdf(): Promise<Pdf>;
  confirmAction: typeof import('../../app/public/ui-surfaces.mjs').confirmAction;
  showReadPlaceholder: typeof import('../../app/public/read-state.mjs').showReadPlaceholder;
  removeSurface: typeof import('../../app/public/surface-motion.mjs').removeSurface;
}

const coordinates = {x: '左侧', y: '顶部', w: '宽度', h: '高度'};
const keys = Object.keys(coordinates) as (keyof Crop)[];

function mountPortrait(d: HTMLDialogElement) {
  const choices = createRef<HTMLDivElement>(), stage = createRef<HTMLDivElement>();
  const canvas = createRef<HTMLCanvasElement>(), box = createRef<HTMLDivElement>();
  const preview = createRef<HTMLImageElement>(), fields = createRef<HTMLFieldSetElement>();
  const cancel = createRef<HTMLButtonElement>(), save = createRef<HTMLButtonElement>();
  const message = createRef<HTMLParagraphElement>();
  const inputs = {} as Record<keyof Crop,HTMLInputElement>;
  const dispose = mountView(d, <>
    <header><h2>从简历选择头像</h2></header>
    <div className="resume-photo-workspace">
      <section className="resume-photo-document" aria-label="简历原页">
        <div ref={choices} className="resume-photo-choices"/>
        <div className="resume-photo-board">
          <div ref={stage} className="resume-photo-stage">
            <canvas ref={canvas} aria-label="照片选区预览" tabIndex={0}/>
            <div ref={box} className="resume-photo-selection" hidden/>
          </div>
        </div>
        <p ref={message} role="status" className="resume-photo-status"/>
      </section>
      <section className="resume-photo-tools">
        <div className="resume-photo-output">
          <h3>头像预览</h3>
          <div className="resume-photo-frame">
            <img ref={preview} className="resume-photo-result" alt="头像预览" hidden/>
          </div>
        </div>
        <fieldset ref={fields} className="resume-photo-coordinates" disabled>
          <legend>选区（%）</legend>
          {keys.map(key => <label key={key}>{coordinates[key]}<input
            type="number" min="0" max="100" step="0.1"
            ref={node => { if (node) {
              inputs[key] = node;
              node.value = key === 'w' || key === 'h' ? '100' : '0';
            }}}
            aria-label={'选区'+coordinates[key]+'百分比'}/></label>)}
        </fieldset>
      </section>
    </div>
    <footer>
      <button type="button" ref={cancel}>跳过</button>
      <button type="button" ref={save} className="primary" disabled>使用此照片</button>
    </footer>
  </>);
  return {
    choices: choices.current!, stage: stage.current!, canvas: canvas.current!, box: box.current!,
    preview: preview.current!, fields: fields.current!, message: message.current!,
    cancel: cancel.current!, save: save.current!, inputs, dispose,
  };
}

const photoErrors: Record<string,string> = {
  photo_format:'图片格式暂不支持', photo_size:'图片过大，请另行上传较小的头像',
  photo_pdf:'PDF 页数或页面尺寸超出预览限制', photo_crop:'请先框选照片区域',
  photo_large:'照片压缩后仍过大，请缩小选区',
};
function errorText(e: Error) {
  if (e.name === 'PasswordException') return 'PDF 需要密码，请解除密码后重试';
  return e.message?.startsWith('photo_') ? photoErrors[e.message] : '图片无法读取，可跳过并继续导入文字';
}

export function createResumePortrait(services: PhotoServices) {
  const {imageCanvas, avatarData, extractDocxImages, loadPdf, showReadPlaceholder, removeSurface, confirmAction} = services;
  return async function openResumePhoto({bytes, kind, api, onSaved}: PortraitOptions) {
    const d = document.createElement('dialog');
    document.body.append(d);
    d.className = 'resume-photo-dialog';
    d.setAttribute('aria-label', '从简历选择头像');
    const {choices,stage,canvas,box,preview,fields,message,cancel,save,inputs,dispose} = mountPortrait(d);
    let pdfTask: DocumentTask, renderTask: {cancel(): void} | undefined;
    let source: HTMLCanvasElement | null | undefined, crop: Crop | null, start: Drag | null;
    let token = 0, saving = false, closed = false;
    const alive = () => !closed && d.isConnected;
    cancel.onclick = () => { if (!saving) d.close(); };
    save.onclick = () => void commit();
    d.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    d.addEventListener('close', () => {
      closed = true;
      token++;
      renderTask?.cancel();
      void pdfTask?.destroy();
      source = null;
      void removeSurface(d).then(removed => {
        if (removed) canvas.width = canvas.height = 1;
        dispose();
      });
    }, {once:true});
    d.showModal();
    function report(e: unknown) {
      message.role = 'alert';
      message.textContent = errorText(e as Error) ?? '图片无法读取，可跳过并继续导入文字';
    }

    function update(editing?: HTMLInputElement) {
      if (!source || !crop) return;
      box.hidden = false;
      box.style.left = crop.x / source.width * 100 + '%';
      box.style.top = crop.y / source.height * 100 + '%';
      box.style.width = crop.w / source.width * 100 + '%';
      box.style.height = crop.h / source.height * 100 + '%';
      for (const key of keys) if (inputs[key] !== editing) {
        const size = key === 'x' || key === 'w' ? source.width : source.height;
        inputs[key].value = (crop[key] / size * 100).toFixed(1);
      }
      save.disabled = crop.w < 2 || crop.h < 2;
      try {
        preview.src = avatarData(source, crop);
        preview.hidden = false;
      } catch {
        preview.hidden = true;
        save.disabled = true;
      }
    }
    function resetCrop() {
      start = null;
      delete canvas.dataset.cropPosition;
      crop = null;
      box.hidden = true;
      preview.hidden = true;
      preview.removeAttribute('src');
      save.disabled = true;
      for (const k of keys) inputs[k].value = k === 'w' || k === 'h' ? '100' : '0';
    }
    function show(c: HTMLCanvasElement, full: boolean) {
      resetCrop();
      fields.disabled = false;
      source = c;
      stage.style.setProperty('--photo-ratio', String(c.width / c.height));
      stage.style.setProperty('--photo-width', c.width+'px');
      canvas.width = c.width;
      canvas.height = c.height;
      canvas.getContext('2d')!.drawImage(c, 0, 0);
      crop = full ? {x:0, y:0, w:c.width, h:c.height} : null;
      if (crop) update();
    }
    for (const input of Object.values(inputs)) {
      input.onblur = () => { if (crop && source) update(); };
      input.oninput = () => {
        if (!source || saving) return;
        const values = Object.fromEntries(Object.entries(inputs).map(([k,n]) =>
          [k, Math.max(0, Math.min(100, Number(n.value) || 0))]));
        crop = {
          x: values.x / 100 * source.width, y: values.y / 100 * source.height,
          w: Math.min(values.w, 100-values.x) / 100 * source.width,
          h: Math.min(values.h, 100-values.y) / 100 * source.height,
        };
        update(input);
      };
    }
    function point(e: PointerEvent, image: HTMLCanvasElement) {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(image.width, (e.clientX-r.left) / r.width * image.width)),
        y: Math.max(0, Math.min(image.height, (e.clientY-r.top) / r.height * image.height)),
      };
    }
    function movableAt(image: HTMLCanvasElement, {x,y}: Point) {
      return crop && (crop.w < image.width || crop.h < image.height)
        && x >= crop.x && x <= crop.x+crop.w && y >= crop.y && y <= crop.y+crop.h;
    }
    function moveCrop(image: HTMLCanvasElement, original: Crop, dx: number, dy: number) {
      crop = {...original,
        x: Math.max(0, Math.min(image.width-original.w, original.x+dx)),
        y: Math.max(0, Math.min(image.height-original.h, original.y+dy)),
      };
      update();
    }
    canvas.onpointerdown = e => {
      if (e.button !== 0 || !source || saving || start) return;
      const from = point(e, source);
      start = {from, original:crop && {...crop}, move:movableAt(source,from), id:e.pointerId};
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = e => {
      if (!source || saving) return;
      const end = point(e, source);
      if (!start) {
        canvas.dataset.cropPosition = movableAt(source,end) ? 'move' : 'draw';
        return;
      }
      if (start.id !== e.pointerId) return;
      const dx = end.x - start.from.x, dy = end.y - start.from.y;
      if (start.move) moveCrop(source, start.original!, dx, dy);
      else {
        crop = {x:Math.min(start.from.x,end.x), y:Math.min(start.from.y,end.y), w:Math.abs(dx), h:Math.abs(dy)};
        update();
      }
    };
    canvas.onpointerup = e => { if (start?.id === e.pointerId) start = null; };
    canvas.onpointercancel = e => {
      if (start?.id !== e.pointerId) return;
      const previous = start.original;
      resetCrop();
      if (previous) { crop = previous; update(); }
    };
    canvas.onkeydown = e => {
      if (!crop || !source || saving || e.altKey || e.ctrlKey || e.metaKey) return;
      const offset = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (offset) {
        e.preventDefault();
        moveCrop(source, crop, offset[0]*source.width/100, offset[1]*source.height/100);
      }
    };

    async function commit() {
      if (saving || !crop) return;
      saving = true;
      save.disabled = true;
      cancel.disabled = true;
      try {
        const photo = avatarData(source!, crop);
        const current = (await api('/api/profile')).profile;
        if (!alive()) return;
        const replace = !!current.personalInformation?.photo;
        if (!await confirmAction(replace ? '将替换当前个人头像，其他资料保持不变。' : '将此照片保存为个人头像？', {
          copyId:"P072", copyValues:{操作:replace?'替换':'保存', 动作:replace?'替换当前':'保存为'},
          title:replace?'替换已有头像':'保存个人头像', confirmLabel:replace?'确认替换':'确认保存', parent:d,
        })) return;
        await api('/api/profile/edit', {
          operation:'set_personal_information', expected_revision:current.revision,
          data:{...current.personalInformation, photo},
        });
        document.dispatchEvent(new Event('career-data-changed'));
        onSaved?.(photo);
        d.close();
      } catch (e) {
        message.role = 'alert';
        message.textContent = (e as Error).message === 'profile_revision_conflict'
          ? '资料已变化，请重试并重新确认' : '头像保存失败或未确认，请重试或核对个人资料';
      } finally {
        saving = false;
        if (alive()) { save.disabled = !crop || preview.hidden; cancel.disabled = false; }
      }
    }
    try {
      if (kind === 'docx') {
        const result = await extractDocxImages(bytes);
        if (!alive()) return;
        let count = 0, failed = result.skipped, pixels = 0;
        for (const image of result.images) {
          if (!alive()) return;
          try {
            const c = await imageCanvas(image.data);
            if (!alive()) return;
            if (pixels + c.width*c.height > 12_000_000) {
              c.width = c.height = 1;
              throw Error('photo_size');
            }
            pixels += c.width*c.height;
            count++;
            const button = document.createElement('button');
            choices.append(button);
            button.type = 'button';
            button.onclick = () => { if (!saving) show(c,true); };
            button.setAttribute('aria-label','选择图片 '+count);
            const thumb = document.createElement('img');
            button.append(thumb);
            thumb.src = avatarData(c, {x:0,y:0,w:c.width,h:c.height});
            thumb.alt = '候选图片 '+count;
            if (!source) show(c,true);
          } catch { failed++; }
        }
        if (alive()) {
          const found = count === 1 ? '找到 1 张图片，请确认是否用作头像' : '找到 '+count+' 张图片，请选择本人照片';
          message.textContent = count ? found + (failed ? '；部分图片无法预览' : '')
            : failed ? '未找到可读取的 JPEG/PNG 图片，可跳过' : '未找到内嵌照片，可跳过';
        }
      } else {
        const pdfjs = await loadPdf();
        if (!alive()) return;
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.mjs';
        const options = {
          data: new Uint8Array(bytes.slice(0)), isEvalSupported:false, maxImageSize:16_000_000,
        };
        pdfTask = pdfjs.getDocument(options);
        const pdf = await pdfTask.promise;
        if (!alive()) return;
        if (pdf.numPages > 100) throw Error('photo_pdf');
        const label = document.createElement('label');
        choices.append(label);
        label.className = 'resume-photo-page-selector';
        const caption = document.createElement('span');
        caption.textContent = '页码';
        const select = document.createElement('select');
        label.append(caption, select);
        select.setAttribute('aria-label', 'PDF 页码');
        for (let i = 1; i <= pdf.numPages; i++) {
          const option = document.createElement('option');
          option.textContent = String(i);
          select.append(option);
          option.value = String(i);
        }
        async function page(number: number) {
          const version = ++token;
          renderTask?.cancel();
          save.disabled = true;
          source = null;
          resetCrop();
          fields.disabled = true;
          showReadPlaceholder(message, '正在加载页面');
          let timeout;
          try {
            const p = await pdf.getPage(number);
            if (!alive() || version !== token) return;
            const base = p.getViewport({scale:1});
            if (!Number.isFinite(base.width * base.height) || base.width <= 0 || base.height <= 0
              || base.width * base.height > 100_000_000) throw Error('photo_pdf');
            const scale = Math.min(2, 1600/Math.max(base.width,base.height));
            const viewport = p.getViewport({scale});
            const c = document.createElement('canvas');
            c.width = Math.ceil(viewport.width);
            c.height = Math.ceil(viewport.height);
            // PDF.js accepts the context alone and uses its canvas when omitted.
            const params = {canvasContext:c.getContext('2d')!, viewport};
            const task = p.render(params as Parameters<typeof p.render>[0]);
            renderTask = task;
            timeout = setTimeout(() => task.cancel(), 15000);
            await task.promise;
            if (alive() && version === token) {
              show(c,false);
              message.replaceChildren();
              message.role = 'status';
            }
            p.cleanup();
          } catch (e) {
            if (alive() && version === token) report(e);
          } finally { clearTimeout(timeout); }
        }
        select.onchange = () => { if (!saving) void page(Number(select.value)); };
        await page(1);
      }
    } catch (e) { if (alive()) report(e); }
    return d;
  };
}
