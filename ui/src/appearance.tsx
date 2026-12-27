import {useCallback, useLayoutEffect, useRef, useState} from 'react';
import {Icon, SwitchRow, mountPanel} from './SettingsControls';
import type {CSSProperties, MouseEvent} from 'react';
import type {AppearanceHost, Presentation} from './presentation';
import {paintInk, presets} from './colors';
import {ColorPicker} from './ColorPicker';

const modes = [['system', '系统'], ['light', '浅色'], ['dark', '深色']] as const;
const pointers = [['theme', '主题指针'], ['system', '系统默认']] as const;
const isDefault = (p: Partial<Presentation>) => p.defaultAccent ?? (!p.accent || p.accent === 'purple');

function beyond(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right ||
    event.clientY < box.top || event.clientY > box.bottom;
}

function Accent({host, preferences}: {host: AppearanceHost; preferences: Partial<Presentation>}) {
  const detail = useRef<HTMLDivElement>(null);
  const custom = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  const generation = useRef(0);
  const [picker, setPicker] = useState<{key:number; initial:string} | null>(null);
  const defaultColor = isDefault(preferences);
  const id = defaultColor ? 'purple' : preferences.accent || 'purple';
  const preset = presets.find(([key]) => key === id);
  const swatch = {
    '--swatch':preset ? 'var(--subtle)' : id,
    '--paint-ink':!preset && /^#[\da-f]{6}$/i.test(id) ? paintInk(id) : undefined,
  } as CSSProperties;

  const hide = useCallback((focus: boolean) => {
    const element = dialog.current;
    if (!element?.open) return;
    const key = ++generation.current;
    element.close();
    if (focus && custom.current?.getClientRects().length) custom.current.focus({preventScroll:true});
    host.afterExit(element, () => {
      if (key === generation.current && !element.open) setPicker(null);
    });
  }, [host]);

  useLayoutEffect(() => {
    const page = detail.current?.closest('.settings-detail');
    const leave = () => hide(false);
    page?.addEventListener('settings-leave', leave);
    return () => page?.removeEventListener('settings-leave', leave);
  }, [hide]);

  function openPicker() {
    const element = dialog.current!;
    if (element.open) return hide(true);
    const initial = preset ? preset[2] ?? preset[0] : /^#[\da-f]{6}$/i.test(id) ? id : presets[0][2];
    setPicker({key:++generation.current, initial});
    element.showModal();
  }

  function select(accent: string) {
    host.update({accent, defaultAccent:false});
  }

  return <>
    <button type="button" className="settings-entry appearance-disclosure"
      aria-expanded="true" aria-controls="theme-color-options" onClick={event => {
        const trigger = event.currentTarget;
        const open = trigger.getAttribute('aria-expanded') !== 'true';
        if (!open) hide(false);
        host.reveal(trigger, detail.current!, open);
      }}>
      <Icon path={host.iconPath('accent')}/><span>主题色</span>
      <span className="appearance-summary">{defaultColor ? '默认紫色' : preset?.[1] || id.toUpperCase()}</span>
      <Icon path={host.iconPath('next')}/>
    </button>
    <div ref={detail} id="theme-color-options" className="appearance-color-options">
      <SwitchRow host={host} title="使用默认主题色" checked={defaultColor}
        change={() => {hide(false); host.update({defaultAccent:!isDefault(host.read())});}}/>
      <div className="appearance-swatches">
        {presets.map(([key, name, hex = key]) =>
          <div key={key} className="settings-paint-item">
            <button type="button" className="appearance-swatch" aria-label={name} title={name}
              style={{'--swatch':hex} as CSSProperties} aria-pressed={key === id}
              onClick={() => {hide(false); select(key);}}>
              <span aria-hidden="true">✓</span>
            </button>
            <span className="settings-paint-name">{name}</span>
          </div>)}
        <div className="settings-paint-item">
          <button ref={custom} type="button" className="appearance-custom" aria-label="自定义"
            aria-haspopup="dialog" aria-controls="custom-theme-picker" aria-pressed={!preset}
            style={swatch} onClick={openPicker}>{preset ? '◉' : '✓'}</button>
          <span className="settings-paint-name">自定义</span>
        </div>
      </div>
      <dialog ref={dialog} id="custom-theme-picker" aria-label="自定义主题色"
        onCancel={event => {event.preventDefault(); hide(true);}}
        onPointerDown={event => {outside.current = beyond(event);}}
        onClick={event => {
          if (outside.current && beyond(event)) hide(true);
          outside.current = false;
        }}>
        {picker && <ColorPicker key={picker.key} initial={picker.initial} save={select} close={() => hide(true)}/>}
      </dialog>
    </div>
  </>;
}

function Appearance({host}: {host: AppearanceHost}) {
  const [preferences, setPreferences] = useState(() => host.read());
  useLayoutEffect(() => {
    const paint = () => setPreferences(host.read());
    document.addEventListener('presentation-change', paint);
    return () => document.removeEventListener('presentation-change', paint);
  }, [host]);

  return <>
    <section className="appearance-group">
      <h3 className="appearance-group-title">显示模式</h3>
      <div className="appearance-modes">
        {modes.map(([mode, label]) =>
          <button key={mode} type="button" className="secondary"
            aria-pressed={mode === (preferences.colorMode || 'light')}
            onClick={() => host.update({colorMode:mode})}>{label}</button>)}
      </div>
      <Accent host={host} preferences={preferences}/>
    </section>
    <section className="appearance-group">
      <h3 className="appearance-group-title">鼠标指针</h3>
      <div className="appearance-modes pointer-modes" role="group" aria-label="鼠标指针">
        {pointers.map(([mode, label]) =>
          <button key={mode} type="button" className="secondary"
            aria-pressed={mode === (preferences.pointerMode === 'system' ? 'system' : 'theme')}
            onClick={() => host.update({pointerMode:mode})}>{label}</button>)}
      </div>
      <SwitchRow host={host} title="减少动态效果" icon={host.iconPath('motion')} checked={!!preferences.reduceMotion}
        change={() => host.update({reduceMotion:!host.read().reduceMotion})}/>
    </section>
  </>;
}

export function mountAppearance(panel: HTMLElement, host: AppearanceHost) {
  panel.classList.add('settings-reference-body');
  mountPanel(panel, <Appearance host={host}/>);
}
