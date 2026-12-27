import {createPanel} from './SettingsControls';
import type {SettingsSection, OpenSection} from './settings-contract';

type Renderer = (target: HTMLElement, open: OpenSection) => unknown;
type Panels = Record<SettingsSection, Renderer>;
interface Host {
  settingsPressFeedback(root: HTMLElement): void;
  settingsButton(root: HTMLElement, text: string, action: () => void): void;
  appearanceTransition(target: HTMLElement, enter: boolean, progress: number): Animation | null;
}

const headings: Record<SettingsSection, string> = {
  appearance: '主题与外观',
  about: '关于',
  'update-log': '更新日志',
  backup: '备份与恢复',
};

function Heading({section, onBack}: {section: SettingsSection | ''; onBack(): void}) {
  const label = section === 'update-log' ? '返回关于' : '返回设置';
  return <>
    <button type="button" className="secondary" id="settings-back-overview"
      aria-label={section ? label : undefined} onClick={onBack}>{section ? '←' : '‹ 返回设置'}</button>
    <h2 hidden={!section}>{section ? headings[section] : ''}</h2>
  </>;
}

// Normalize existing bookmarks before mounting a panel. Keep unrelated history fields.
function currentDestination() {
  const url = new URL(location.href);
  if (url.searchParams.get('section') === 'support') {
    url.search = '';
    url.hash = '';
    history.replaceState(history.state, '', url);
  }
  const legacy = url.searchParams.get('section') || '';
  if (['privacy', 'update', 'updates', 'software-updates', 'support-privacy'].includes(legacy) ||
      ['#software-updates', '#settings-updates', '#updates', '#update-log'].includes(url.hash)) {
    url.searchParams.set('section', url.hash === '#update-log' ? 'update-log' : 'about');
    url.hash = '';
    history.replaceState(history.state, '', url);
  }
  return url.searchParams.get('section') || '';
}

function scrollHost(root: HTMLElement) {
  for (let el = root.parentElement; el; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  return document.scrollingElement!;
}

export function createSettingsWorkspace(host: Host) {
  return function settingsWorkspace(root: HTMLElement, renderOverview: Renderer, details: Panels) {
    const overview = document.createElement('div');
    overview.className = 'settings-overview';
    const detail = document.createElement('div');
    detail.className = 'settings-detail';
    detail.hidden = true;
    const header = document.createElement('header');
    header.className = 'settings-detail-heading';
    detail.append(header);
    const renderHeading = createPanel(header);
    root.replaceChildren(overview, detail);

    const panels = new Map<SettingsSection, HTMLElement>();
    const shell = root.closest<HTMLElement>('.app');
    let active: SettingsSection | '' = '';
    let returnOffset = 0, frame = 0;
    let returnTo: HTMLElement | null = null;
    let surfaceMotion: Animation | null = null;
    let shellWasInert = false, leaving = false, backPending = false;

    const open: OpenSection = (id, trigger) => {
      if (!Object.hasOwn(details, id) || leaving || backPending || active === id) return;
      returnOffset = scrollHost(root).scrollTop;
      returnTo = trigger;
      history.replaceState({...history.state, settingsScroll: returnOffset, settingsFocus: trigger.id}, '');
      const url = new URL(location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('section', id);
      history.pushState({...history.state, settingsInternal: true}, '', url);
      render(true);
    };

    function goBack() {
      if (leaving || backPending) return;
      if (history.state?.settingsInternal) {
        backPending = true;
        history.back();
        return;
      }
      const url = new URL(location.href);
      url.search = '';
      url.hash = '';
      if (active === 'update-log') url.searchParams.set('section', 'about');
      history.replaceState(history.state, '', url);
      render(true);
    }

    function leave(focus: boolean) {
      if (leaving) return;
      leaving = true;
      detail.dispatchEvent(new Event('settings-leave'));
      const progress = Number(getComputedStyle(detail).opacity);
      surfaceMotion?.cancel();
      surfaceMotion = host.appearanceTransition(detail, false, progress);
      const finish = () => {
        if (!leaving) return;
        leaving = false;
        surfaceMotion?.cancel();
        surfaceMotion = null;
        const previous = active;
        active = '';
        // A subsequent visit must use the latest verified release.
        if (previous === 'update-log') {
          const panel = panels.get(previous);
          panel?.dispatchEvent(new Event('settings-discard'));
          panel?.remove();
          panels.delete(previous);
        }
        if (detail.classList.contains('settings-appearance-screen')) {
          detail.classList.remove('settings-appearance-screen');
          root.append(detail);
          if (shell) shell.inert = shellWasInert;
        }
        render(focus, previous);
      };
      if (surfaceMotion) surfaceMotion.finished.then(finish, () => {});
      else finish();
    }

    function showPanel(section: SettingsSection) {
      if (panels.has(section)) return;
      const panel = document.createElement('section');
      panel.id = 'settings-' + section;
      panels.set(section, panel);
      detail.append(panel);
      const mount = async () => {
        panel.replaceChildren();
        panel.setAttribute('aria-busy', 'true');
        try {
          await details[section](panel, open);
        } catch {
          const error = document.createElement('p');
          error.role = 'status';
          error.textContent = '暂时无法读取，请重试。';
          panel.append(error);
          host.settingsButton(panel, '重新读取', mount);
        } finally {
          panel.removeAttribute('aria-busy');
        }
      };
      void mount();
    }

    function render(focus = false, departed: SettingsSection | '' = '') {
      const id = currentDestination();
      const next = Object.hasOwn(details, id) ? id as SettingsSection : '';
      if (active && next !== active) return leave(focus);
      const resumeFrom = leaving ? Number(getComputedStyle(detail).opacity) : null;
      if (leaving) {
        leaving = false;
        surfaceMotion?.cancel();
        surfaceMotion = null;
      }
      const previous = departed || active;
      active = next;
      document.dispatchEvent(new Event('settings-update-view'));
      header.classList.toggle('reference-heading', !!next);
      renderHeading(<Heading section={next} onBack={goBack}/>);
      detail.dataset.section = next;
      overview.hidden = !!next && next !== 'appearance';
      detail.hidden = !next;
      // Move the same surface out of the inert shell. Keep its controls and focus.
      if (next === 'appearance' && !detail.classList.contains('settings-appearance-screen')) {
        detail.classList.add('settings-appearance-screen');
        document.body.append(detail);
        if (shell) {
          shellWasInert = shell.inert;
          shell.inert = true;
        }
        detail.scrollTop = 0;
      }
      if (next && (next !== previous || resumeFrom !== null)) {
        const entering = host.appearanceTransition(detail, true, resumeFrom ?? 0);
        surfaceMotion = entering;
        entering?.finished.then(() => {
          if (surfaceMotion === entering) {
            entering.cancel();
            surfaceMotion = null;
          }
        }, () => {});
      }
      for (const [key, panel] of panels) panel.hidden = key !== next;
      if (next) showPanel(next);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (next) {
          // A keyboard action may focus the download switch before the first frame.
          if (next === 'about' && panels.get(next)?.contains(document.activeElement)) return;
          const resumeAbout = previous === 'update-log' && next === 'about';
          if (next !== 'appearance') scrollHost(root).scrollTop = resumeAbout ? (history.state?.settingsScroll ?? returnOffset) : 0;
          if (resumeAbout) document.getElementById('update-log')?.focus({preventScroll: true});
          else if (focus || next === 'update-log' || next === 'about') header.querySelector('button')?.focus({preventScroll: true});
          return;
        }
        if (previous) {
          scrollHost(root).scrollTop = history.state?.settingsScroll ?? returnOffset;
          const opener = document.getElementById(history.state?.settingsFocus) || returnTo;
          const target = opener && !opener.closest('[hidden]') ? opener :
            document.getElementById('settings-tab-' + (previous === 'about' ? 'help' : previous));
          if (focus) {
            target?.focus({preventScroll: true});
            if (target !== opener || (!returnTo && history.state?.settingsScroll == null)) target?.scrollIntoView({block: 'nearest'});
          }
        } else if (id === 'generated-files' || id === 'help') {
          document.getElementById('settings-tab-' + id)?.scrollIntoView({block: 'nearest'});
        }
      });
    }

    host.settingsPressFeedback(overview);
    host.settingsPressFeedback(detail);
    detail.addEventListener('keydown', event => {
      if (active && event.key === 'Escape' && !event.defaultPrevented &&
          !(event.target instanceof Element && event.target.closest('dialog[open],select,[aria-expanded=true][role=combobox]'))) {
        event.preventDefault();
        goBack();
      }
    });
    renderOverview(overview, open);
    render();
    window.addEventListener('popstate', () => {
      backPending = false;
      render(true);
    });
  };
}
