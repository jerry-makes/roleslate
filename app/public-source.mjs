// @ts-check
/**
 * @import {PageOptions} from '../ui/source-transport'
 * @typedef {{signal?:AbortSignal,aiDetail?:boolean,url?:string,etag?:string|null,lastModified?:string|null,publicFeed?:boolean,beforeRequest?:()=>void,beforeRead?:(url:URL)=>unknown}} Conditions
 * @typedef {Error&{redirectCount:number,httpStatus?:number|null}} Failure
 */
import { lookup } from 'node:dns/promises';
import { resolveSourceTarget, readPublicPage, sourceURL, canonicalURL } from './job-source.mjs';

export const SOURCE_LIMITS = Object.freeze({ timeoutMs: 10000, maxBytes: 512000, redirects: 3, cacheTtlMs: 15 * 60000, previewTtlMs: 10 * 60000 });
export const SOURCE_MESSAGES = {
  source_address_blocked: '该网址指向本地或内部网络，不能访问。',
  invalid_source_url: '请输入不含账号密码的公开 HTTP 或 HTTPS 岗位链接。',
  source_access_required: '页面拒绝访问或要求登录、验证，请打开原链接确认。',
  source_not_found: '未找到该页面，请核对原链接或更换公开来源。',
  source_gone: '原页面已移除，请查看原文或更换公开来源。',
  source_temporary: '来源暂时无法读取，请稍后重试。',
  source_identity_conflict: '岗位身份不一致，请核对原文后重新读取。',
  source_network_failed: '网络连接失败，请检查网络后重试。',
  source_fetch_failed: '服务器未能返回可读取的页面，请打开原链接确认。',
  source_content_type: '页面格式暂不支持，请手动粘贴岗位描述。',
  source_too_large: '页面内容过大，无法读取，请使用具体岗位链接。',
  source_redirect_limit: '页面重定向过多，请使用最终招聘页面链接。',
  source_render_required: '该页面需要浏览器渲染，可粘贴公开岗位表格或手动填写。',
  source_insufficient: '这个页面没有找到可识别的岗位信息。',
  source_multiple_jobs: '页面包含多个岗位，请使用单个岗位链接或粘贴岗位描述。',
  source_timeout: '读取岗位超时，请稍后重试或粘贴岗位描述。',
};
/** @param {PageOptions} [options] */
export function createPublicHttpFetcher({ resolve = lookup, read = readPublicPage, timeoutMs = SOURCE_LIMITS.timeoutMs, maxBytes = SOURCE_LIMITS.maxBytes } = {}) {
  /** @param {string} value @param {Conditions} [conditional] */
  return async (value, conditional = {}) => {
    const signal = conditional?.signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), conditional.signal]) : AbortSignal.timeout(timeoutMs);
    /** @template T @param {PromiseLike<T>} promise @returns {Promise<T>} */
    const bounded = promise => new Promise((done, fail) => {
      const abort = () => fail(new Error('source_timeout'));
      signal.addEventListener('abort', abort, { once: true });
      Promise.resolve(promise).then(done, error => fail(signal.aborted ? new Error('source_timeout') : error))
        .finally(() => signal.removeEventListener('abort', abort));
      if (signal.aborted) abort();
    });
    const maxResponseBytes = conditional?.aiDetail === true ? Math.max(maxBytes, 2 * 1024 * 1024) : maxBytes;
    let url = sourceURL(value);
    for (let redirectCount = 0; redirectCount <= SOURCE_LIMITS.redirects; redirectCount++) {
      let httpStatus = null;
      try {
      const target = await bounded(resolveSourceTarget(url.href, resolve));
      /** @type {Record<string,string>} */
      const headers = {};
      // Conditional validators belong only to the cached resource, never another redirect origin.
      if (redirectCount === 0 && (!conditional?.url || canonicalURL(conditional.url) === canonicalURL(url.href))) {
        if (typeof conditional?.etag === 'string') headers['if-none-match'] = conditional.etag;
        if (typeof conditional?.lastModified === 'string') headers['if-modified-since'] = conditional.lastModified;
      }
      conditional?.beforeRequest?.();
      await conditional?.beforeRead?.(target.url);
      const result = await bounded(read(target, { signal, maxBytes: maxResponseBytes, headers, publicJson: true, publicFeed:conditional?.publicFeed===true }));
      httpStatus = result.status;
      if (result.status === 304) return { ...result, url: url.href, redirectCount };
      if (result.status >= 300 && result.status < 400 && result.location) {
        if (redirectCount === SOURCE_LIMITS.redirects) throw new Error('source_redirect_limit');
        url = sourceURL(new URL(result.location, url).href); continue;
      }
      if (url.hostname==='api.github.com'&&[403,429].includes(result.status)&&result.headers?.githubQuotaExhausted===true)
        throw Object.assign(new Error('source_rate_limited'),{retryAfter:result.headers.retryAfter});
      if ([401,403].includes(result.status)) throw new Error('source_access_required');
      if (result.status !== 200) throw Object.assign(new Error('source_fetch_failed'),{retryAfter:result.headers?.retryAfter});
      if (!['text/html','application/xhtml+xml','text/plain','application/json','application/ld+json','text/json',...(conditional?.publicFeed===true?['application/rss+xml','application/atom+xml','application/xml','text/xml']:[])].includes(/** @type {string} */(result.type))) throw new Error('source_content_type');
      if (typeof result.text !== 'string' || Buffer.byteLength(result.text) > maxResponseBytes) throw new Error('source_too_large');
      return { ...result, url: url.href, canonicalUrl: canonicalURL(url.href), redirectCount };
      } catch (error) { /** @type {Failure} */(error).redirectCount = redirectCount; /** @type {Failure} */(error).httpStatus = httpStatus ?? /** @type {Failure} */(error).httpStatus ?? null; throw error; }
    }
    throw new Error('source_redirect_limit');
  };
}
