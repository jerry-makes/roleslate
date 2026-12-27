import type {BodyStatus} from '../../app/mail-content-status.mjs';

export interface MissingBody {
  host: HTMLElement;
  mail: BodyStatus & {
    mailbox?:string;
    uid?:number;
    uidValidity?:string|null;
    origin?:string;
  };
  authorized?:boolean;
  markWrite(node:HTMLButtonElement):void;
  retry():void;
}

const reasons:Record<string,string>={
  empty:'这封邮件没有文字正文。',
  images:'正文以图片呈现，未加载图片。请到原邮箱查看。',
  attachments:'这封邮件只有附件，未下载附件。请到原邮箱查看。',
  encrypted:'正文已加密，当前无法解密。请到原邮箱查看。',
  too_large:'正文超过安全读取上限，请到原邮箱查看。',
  unsupported:'当前无法识别这封邮件的正文格式，请到原邮箱核对。',
  parse_failed:'正文解析失败，请重新读取或到原邮箱核对。',
};

export function MailBodyStatus({view}: {view:MissingBody}) {
  const {mail, authorized}=view;
  const state=mail.bodyState??'';
  const reason=reasons[state] ?? (mail.truncated
    ? '旧缓存因邮件大小限制未读取正文。'
    : '旧缓存未保留可显示的正文，尚不能确定原邮件是否为空。');
  const canRetry=authorized && mail.mailbox==='INBOX' && mail.uid && mail.uidValidity &&
    !['empty','images','attachments','encrypted','too_large','unsupported'].includes(state);
  return <>
    <p>{reason}</p>
    {canRetry ? <button type="button" className="secondary" aria-label="重新读取正文"
      ref={node=>{if(node)view.markWrite(node);}} onClick={view.retry}>重新读取正文</button>
    : !state && mail.origin!=='paste' && <small>需保留原邮箱连接，才能重新读取这一封邮件。</small>}
  </>;
}
