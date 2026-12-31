import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {SavedGear, GearPatch} from './gear-contract';

type Navigation = typeof import('../../app/public/surface-navigation.mjs');
interface QuotaPorts {
  dialog: HTMLDialogElement;
  options: {reassess:boolean};
  localLimit: {value:string|null} | null;
  preferences: {
    read():Promise<SavedGear>;
    save(patch:GearPatch):Promise<unknown>;
  };
  readLimit():Promise<number|string|null>;
  writeLimit(limit:string, failed:()=>void):void;
  limitError():void;
  anchoredPopover: Navigation['anchoredPopover'];
  dialogTitleHelp: Navigation['dialogTitleHelp'];
}

function QuotaIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 3.3h4l.5 2.5 1.8 1 2.4-.8 2 3.5-1.9 1.7v2l1.9 1.7-2 3.5-2.4-.8-1.8 1-.5 2.5h-4l-.5-2.5-1.8-1-2.4.8-2-3.5 1.9-1.7v-2L3.3 9.5l2-3.5 2.4.8 1.8-1z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>;
}

function QuotaFields({local}: {local:boolean}) {
  return <>
    <label htmlFor="pool-match-round-limit">{local ? '本次匹配岗位数' : '每轮匹配岗位数'}</label>
    <input id="pool-match-round-limit" type="text" inputMode="numeric" pattern="0*[1-9][0-9]*" required/>
    <label className="match-check"><input type="checkbox"/>重新评估已匹配岗位</label>
  </>;
}

// The footer expects two siblings. Keep their placement, native popover and
// the dialog's validation/focus behavior while rendering the contents once.
export function mountMatchQuota(parent: HTMLElement, ports: QuotaPorts) {
  const {dialog, options, localLimit, preferences, limitError, readLimit} = ports;
  const gear = document.createElement('button');
  gear.type = 'button';
  gear.className = 'secondary small pool-collection-settings';
  gear.setAttribute('aria-label', '匹配额度');
  gear.title = '匹配额度';
  gear.setAttribute('aria-haspopup', 'dialog');
  const panel = document.createElement('div');
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label','匹配额度');
  panel.className = 'match-quota-popover';
  parent.append(gear,panel);
  const icon = createRoot(gear), form = createRoot(panel);
  flushSync(() => {
    icon.render(<QuotaIcon/>);
    form.render(<QuotaFields local={!!localLimit}/>);
  });
  const label = panel.querySelector('label')!;
  const field = panel.querySelector('input')!;
  const reassess = panel.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  const help = ports.dialogTitleHelp(label, localLimit ?
    '继续匹配也遵守已设置的匹配额度，达到额度后可手动继续。' :
    '未设置时匹配选定范围内的全部岗位。达到设定数量后暂停，可手动继续。',
    {label:label.textContent + '说明'});
  panel.addEventListener('beforetoggle', event => help.setVisible(event.newState === 'open'));
  field.placeholder = '全部';
  field.required = false;
  let saved: string | undefined;
  gear.onclick = async () => {
    if (panel.matches(':popover-open')) { popup.hide(); return; }
    try {
      const [settings, limit] = await Promise.all([preferences.read(),readLimit()]);
      const value = localLimit ? (settings.resumeMatchLimit ?? limit) : limit;
      if (!gear.isConnected || gear.disabled || !dialog.open) return;
      field.value = value == null ? '' : String(value);
      field.required = value != null;
      reassess.checked = settings.reassess ?? false;
      options.reassess = reassess.checked;
      if (localLimit) localLimit.value = settings.resumeMatchLimit ?? null;
      saved = field.value;
      popup.show();
      field.focus();
      field.select();
    } catch { limitError(); }
  };
  reassess.onchange = () => {
    options.reassess = reassess.checked;
    void preferences.save({reassess:reassess.checked}).catch(limitError);
  };
  function save() {
    if (!field.validity.valid) return false;
    const limit = field.value;
    if (!limit) return true;
    field.required = true;
    if (saved === limit) return true;
    saved = limit;
    const failed = () => { saved = undefined; limitError(); };
    if (localLimit) {
      localLimit.value = limit;
      void preferences.save({resumeMatchLimit:limit}).catch(failed);
    } else ports.writeLimit(limit,failed);
    return true;
  }
  field.onchange = save;
  panel.addEventListener('beforetoggle', event => { if (event.newState === 'closed') save(); });
  field.onkeydown = e => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (field.reportValidity() && save()) { popup.hide(); gear.focus(); }
      return;
    }
    if (!['ArrowUp','ArrowDown'].includes(e.key) || !field.validity.valid) return;
    e.preventDefault();
    const current = BigInt(field.value || 1);
    if (current === 1n && e.key === 'ArrowDown') return;
    field.value = String(current + (e.key === 'ArrowUp' ? 1n : -1n));
    field.select();
    field.dispatchEvent(new Event('input',{bubbles:true}));
    save();
  };
  panel.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      popup.hide();
      gear.focus({preventScroll:true});
    }
  });
  const popup = ports.anchoredPopover(gear,panel,{width:210});
  return () => {
    if (field.validity.valid) return true;
    popup.show();
    field.focus();
    field.reportValidity();
    return false;
  };
}
