import {afterSurfaceExit} from '../../app/public/surface-motion.mjs';
import {PREVIEW_BASE_SCALE} from '../../app/public/resume-preview-scale.mjs';
import {mountResumeZoom} from './ResumeZoom';

type ScreenOptions = {
  toolbarHost?: HTMLElement;
  panOverflow?: boolean;
  initialPercent?: number;
  onReady?: () => void;
  onEscape?: () => void;
  compact?: boolean;
  naturalHeight?: boolean;
  fitContentHeight?: boolean;
  maxHeightFraction?: number;
  workspaceControls?: boolean;
  hideIdentity?: boolean;
  minPercent?: number;
};

type Mode = 'fit' | 'manual';
type Repaint = boolean | number | MutationRecord[] | ResizeObserverEntry[];

function exportFitScale(root: HTMLElement, center: HTMLElement, fit: boolean) {
  const doc = root.ownerDocument, view = doc.defaultView!;
  const sheet = root.getBoundingClientRect();
  // Decide before zooming whether full width needs vertical scrolling. Near the
  // page-height threshold a scrollbar can otherwise repeatedly resize itself.
  const scroll = fit && sheet.width > 0 && sheet.height * view.innerWidth > view.innerHeight * sheet.width;
  doc.documentElement.toggleAttribute('data-fit-scroll', scroll);
  if (!fit) return;
  const paperWidth = parseFloat(view.getComputedStyle(root).width);
  return paperWidth ? (scroll ? center.clientWidth : view.innerWidth) / paperWidth : 1;
}

function enableSheetPan(center: HTMLElement) {
  let drag: {id: number; x: number; left: number} | null = null;
  center.addEventListener('pointerdown', event => {
    // The target belongs to the frame. Parent-window instanceof checks would reject it.
    const target = event.target as Element;
    if (!center.hasAttribute('tabindex') || event.pointerType !== 'mouse' || event.button !== 0 || event.shiftKey ||
      target.closest('a,button,input,textarea,select,[contenteditable]')) return;
    // Keep text selection and touchpad scrolling native.
    if ([...target.childNodes].some(n => n.nodeType === 3 && (n as Text).data.trim())) return;
    drag = {id: event.pointerId, x: event.clientX, left: center.scrollLeft};
    center.setPointerCapture(event.pointerId);
    center.dataset.panning = '';
    event.preventDefault();
  });
  center.addEventListener('pointermove', event => {
    if (drag && event.pointerId === drag.id) center.scrollLeft = drag.left + drag.x - event.clientX;
  });
  center.addEventListener('lostpointercapture', () => {
    drag = null;
    delete center.dataset.panning;
  });
}

function scaleExport(root: HTMLElement, center: HTMLElement, scale: number, mode: Mode, recenter: boolean) {
  // Preserve the paper point at the viewer's centre, even after panning.
  const x = center.scrollWidth > center.clientWidth ? (center.scrollLeft + center.clientWidth / 2) / center.scrollWidth : .5;
  const page = root.ownerDocument.scrollingElement!;
  const y = page.scrollTop > 0 ? (page.scrollTop + page.clientHeight / 2) / page.scrollHeight : 0;
  const next = exportFitScale(root, center, mode === 'fit') ?? scale;
  root.style.zoom = String(next);
  if (recenter && mode === 'manual') {
    center.scrollLeft = x * center.scrollWidth - center.clientWidth / 2;
    if (y) page.scrollTop = y * page.scrollHeight - page.clientHeight / 2;
  }
  if (center.scrollWidth > center.clientWidth) center.tabIndex = 0;
  else center.removeAttribute('tabindex');
  return next;
}

export function createResumeScreen(frame: HTMLIFrameElement, styles: string, {
  toolbarHost, panOverflow = false, initialPercent, onReady = () => {}, onEscape,
  compact = false, naturalHeight = false, fitContentHeight = false, maxHeightFraction = .6,
  workspaceControls = false, hideIdentity = false, minPercent = workspaceControls ? 50 : 10,
}: ScreenOptions = {}) {
  const toolbar = document.createElement('div');
  toolbar.className = 'resume-screen-tools resume-continuous-zoom';
  toolbar.role = 'group';
  toolbar.setAttribute('aria-label', '只读简历缩放');
  if (toolbarHost) toolbarHost.prepend(toolbar);
  else frame.before(toolbar);
  const base = workspaceControls ? PREVIEW_BASE_SCALE : 1;
  const min = minPercent, max = workspaceControls ? 150 : 200;
  const initial = initialPercent == null ? 100 : Math.max(min, Math.min(max, initialPercent));
  let mode: Mode = initialPercent == null ? 'fit' : 'manual';
  let scale = base * initial / 100, disposed = false;
  let mutation: MutationObserver | undefined;
  const zoom = mountResumeZoom(toolbar, {
    workspace: workspaceControls, hideIdentity, reading: frame.classList.contains('resume-library-print') && !compact,
    initial, min, max, base, step: direction => set(scale + direction * .05 * base),
    manual: value => set(value / 100 * base), invalid: () => paint(true),
    fitWidth: () => { mode = 'fit'; paint(); }, reset: () => set(base),
  });
  if (compact) toolbar.hidden = true;

  function set(value: number) {
    mode = 'manual';
    scale = Math.max(min / 100 * base, Math.min(max / 100 * base, Math.round(value / base * 100) / 100 * base));
    paint(true);
  }

  function paint(trigger: Repaint = false) {
    if (disposed || !frame.getClientRects().length) return;
    const doc = frame.contentDocument;
    const root = doc?.getElementById('resume-output');
    if (!doc || !root) return;
    const center = root.closest<HTMLElement>('.resume-screen-center');
    if (center && panOverflow) {
      scale = scaleExport(root, center, scale, mode, Boolean(trigger));
    } else {
      const width = parseFloat(doc.defaultView!.getComputedStyle(root).width) || 794;
      const viewport = doc.documentElement.clientWidth || frame.clientWidth;
      if (mode === 'fit') scale = Math.min(base, Math.max(min / 100 * base, (viewport - 24) / width));
      root.style.zoom = String(scale);
      if (center) center.style.width = Math.max(viewport, width * scale + 24) + 'px';
    }
    const print = doc.getElementById('resume-output-print') as HTMLButtonElement | null;
    const ready = !print || !print.disabled;
    // Observers can recenter the sheet, but only manual input can replace the number under edit.
    zoom.update(scale, mode === 'fit', ready, trigger === true);
    if (naturalHeight) {
      const height = Math.ceil(root.getBoundingClientRect().height) + 24 + 'px';
      if (frame.style.height !== height) frame.style.height = height;
    } else if (fitContentHeight && (mode === 'fit' || !frame.style.height)) {
      const height = Math.min(Math.ceil(root.getBoundingClientRect().height) + 24, Math.floor(innerHeight * maxHeightFraction));
      if (frame.style.height !== height + 'px') frame.style.height = height + 'px';
    }
    zoom.count(root);
    if (ready) {
      root.dataset.screenReady = 'true';
      onReady();
    }
  }

  function loaded() {
    if (disposed) return;
    const doc = frame.contentDocument;
    if (!doc) return;
    const root = doc.getElementById('resume-output');
    if (root && !root.closest('.resume-screen-center')) {
      const center = doc.createElement('div');
      center.className = 'resume-screen-center';
      root.before(center);
      center.append(root);
      if (panOverflow) enableSheetPan(center);
    }
    if (!doc.querySelector('style[data-screen-preview]')) {
      const style = doc.createElement('style');
      style.dataset.screenPreview = '';
      style.textContent = styles;
      doc.head.append(style);
    }
    if (onEscape) doc.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onEscape();
      }
    });
    mutation?.disconnect();
    mutation = new MutationObserver(paint);
    mutation.observe(doc.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['disabled']});
    paint();
    requestAnimationFrame(paint);
  }

  frame.addEventListener('load', loaded);
  const resize = new ResizeObserver(paint);
  resize.observe(frame);
  if (frame.contentDocument?.getElementById('resume-output')) loaded();
  return {
    load(html: string) {
      const css = '<style data-screen-preview>' + styles + '</style>';
      frame.srcdoc = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, css + '</head>') : css + html;
    },
    resize: paint,
    destroy() {
      disposed = true;
      resize.disconnect();
      mutation?.disconnect();
      frame.removeEventListener('load', loaded);
      const release = () => { zoom.dispose(); toolbar.remove(); };
      const closing = toolbar.closest<HTMLDialogElement>('dialog:not([open])');
      if (closing) afterSurfaceExit(closing, release);
      else release();
    },
  };
}
