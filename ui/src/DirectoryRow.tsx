import {useLayoutEffect, useRef, useState} from 'react';
import {Row} from './SettingsControls';
import type {LocationResult, OverviewHost} from './settings-contract';

type Notice = ReturnType<OverviewHost['notify']>;
function describe(result: LocationResult): string {
  if (!result?.path || result.error) throw Error(result?.error || '暂时无法读取保存位置');
  return result.path;
}

export function DirectoryRow({host}: {host: OverviewHost}) {
  const api = host.files;
  const [info, setInfo] = useState<string>();
  const [retry, setRetry] = useState(false);
  const [reading, setReading] = useState(!!api);
  const [choosing, setChoosing] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const pending = useRef({reading:false, choosing:false, revision:0});
  const readNotice = useRef<Notice | null>(null);
  const changeNotice = useRef<Notice | null>(null);

  function display(result: LocationResult) {
    setInfo(describe(result));
    setRetry(false);
    readNotice.current?.dismiss();
    readNotice.current = null;
  }
  async function read() {
    const request = pending.current;
    if (!api || request.reading || request.choosing) return;
    const started = request.revision;
    request.reading = true;
    setReading(true);
    try {
      const result = await api.directory();
      if (started === request.revision) display(result);
    } catch (error) {
      if (started !== request.revision) return;
      setRetry(true);
      readNotice.current?.dismiss();
      readNotice.current = host.notify((error as Error).message, true);
    } finally {
      request.reading = false;
      setReading(false);
    }
  }
  useLayoutEffect(() => { void read(); }, [api]);
  async function choose() {
    const request = pending.current;
    if (!api || request.choosing) return;
    request.choosing = true;
    setChoosing(true);
    try {
      const result = await api.choose();
      if (!result?.canceled) {
        display(result);
        // Only a committed choice supersedes an outstanding initial read.
        request.revision++;
        changeNotice.current?.dismiss();
        changeNotice.current = null;
      }
    } catch (error) {
      changeNotice.current?.dismiss();
      changeNotice.current = host.notify((error as Error).message, true);
    } finally {
      request.choosing = false;
      setChoosing(false);
    }
  }
  async function reveal() {
    if (!api?.revealDirectory) return;
    setRevealing(true);
    try {
      const result = await api.revealDirectory();
      if (!result?.ok) throw Error(result?.error || '无法打开保存目录');
    } catch (error) { host.notify((error as Error).message, true); }
    finally { setRevealing(false); }
  }

  const empty = !api ? '请在桌面工作台设置保存目录。' : retry ? '暂时无法读取保存位置' : '';
  const description = <p className="document-directory-value">{info ?? empty}</p>;
  return <Row id="settings-tab-generated-files" title="生成文件保存位置"
    icon={host.iconPath('folder')} description={description}>
    {api && <>
      {api.revealDirectory && <button type="button" className="secondary" onClick={reveal}
        disabled={choosing || reading || retry || revealing}>打开文件夹</button>}
      <button type="button" className="secondary" disabled={choosing} onClick={choose}>更改</button>
      <button type="button" className="secondary" disabled={choosing || reading}
        hidden={!retry} onClick={read}>重新读取</button>
    </>}
  </Row>;
}
