import {workbenchUrl, workbenchRoute as route} from '../../app/public/workbench-paths.mjs';
import type {createWorkbenchService} from '../../app/workbench-service.mjs';

type Service = ReturnType<typeof createWorkbenchService>;
type Reply<K extends keyof Service> = Awaited<ReturnType<Service[K]>>;
type InboxQuery = {page:number; filter:string; source:string; q:string};
type Routes = typeof route;
type Resource = Routes[keyof Routes];
type Query = `${Routes['history' | 'summaryPage' | 'mail' | 'association']}?${string}`;

const extended: readonly string[] = [route.connect, route.testAccount, route.mailBody];

export function createWorkbenchRequest(inboxQuery: () => InboxQuery | null) {
  function request(): Promise<Reply<'view'>>;
  function request(path: Routes['connectionProgress']): Promise<Reply<'connectionProgress'>>;
  function request(path: `${Routes['mail']}?${string}`): Promise<Reply<'mail'>>;
  function request(path: `${Routes['association']}?${string}`): Promise<Reply<'mailAssociation'>>;
  function request(path: `${Routes['history']}?${string}`): Promise<Reply<'historyPage'>>;
  function request(path: `${Routes['summaryPage']}?${string}`): Promise<Reply<'summaryPage'>>;
  function request(path: Resource | Query, body?: unknown): Promise<unknown>;
  async function request(path: string = '', body?: unknown):Promise<unknown> {
    if (!path) {
      const params = inboxQuery();
      path = params ? '?' + new URLSearchParams({...params, page:String(params.page)}) : '?page=1&screen=tasks';
    }
    let response: Response;
    let result: {error?:string; failure?:unknown};
    try {
      response = await fetch(workbenchUrl.view + path, {
        method: body === undefined ? 'GET' : 'POST',
        signal: AbortSignal.timeout(extended.includes(path) ? 40000 : 15000),
        headers: {
          'x-profile-key': localStorage.getItem('career-profile-local-key') ?? '',
          ...(body === undefined ? {} : {'content-type':'application/json'})
        },
        ...(body === undefined ? {} : {body:JSON.stringify(body)})
      });
      result = await response.json();
    } catch {
      // A missing response doesn't establish whether the operation was applied.
      throw Object.assign(Error('暂未收到服务响应，操作结果尚未确认。请检查当前状态，不要重复提交。'), {uncertain:true});
    }
    if (!response.ok) {
      throw Object.assign(Error(result.error ?? '操作未完成，请重试。'), {failure:result.failure});
    }
    return result;
  }
  return request;
}
