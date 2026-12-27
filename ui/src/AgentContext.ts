import type {Context, Session, sessionContext, agentScope, AGENT_SCENES} from '../../app/public/agent-scenes.mjs';

type Binding = Context & {timeZone?: string; resumeName?: string; applicationStatus?: string};
type Selection = Partial<Binding>;
type Chat = Session & {createdAt: string; updatedAt?: string};
type Page = {
  global: boolean;
  pool: boolean;
  jobRequired: boolean;
  scenes: typeof AGENT_SCENES;
  sessionContext: typeof sessionContext;
  agentScope: typeof agentScope;
};
const identifiers = ['page', 'experienceId', 'jobOpportunityId', 'workspaceId', 'resumeId', 'applicationId', 'mailId'] as const;

function bindingFields(value?: Binding | null, includeZone = false) {
  const fields = includeZone ? [...identifiers, 'timeZone' as const] : identifiers;
  return Object.fromEntries(fields.filter(key => value?.[key]).map(key => [key, value![key]]));
}

function sameObject(current: Record<string, unknown>, bound: Binding) {
  if (current.mailId || bound.mailId) return bound.mailId === current.mailId;
  if (current.resumeId) return bound.resumeId === current.resumeId;
  if (current.experienceId) return bound.experienceId === current.experienceId;
  if (current.applicationId) return bound.applicationId === current.applicationId;
  return [current.jobOpportunityId, current.workspaceId].filter(Boolean)
    .some(id => id === bound.jobOpportunityId || id === bound.workspaceId);
}

export function agentContext({global, pool, jobRequired, scenes, sessionContext, agentScope}: Page) {
  function resolve(center: Binding | null, selected: Selection | null, bound?: Binding | null) {
    if (global) return {
      ...bindingFields(center),
      page: center?.page ?? '/assistant',
      timeZone: center?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    };
    const params = new URLSearchParams(location.search);
    const dialog = document.querySelector<HTMLElement>('#opportunity-dialog[open]');
    const mailId = location.pathname === '/mailbox' &&
      document.querySelector<HTMLElement>('[data-mail-id][aria-pressed=true]')?.dataset.mailId;
    const ids = mailId ? {mailId} : selected ?? (dialog ? {jobOpportunityId: dialog.dataset.noteObject} : null) ?? {};
    const next: Omit<Binding,'workspaceId'> & {workspaceId?: string | null} = {
      page: ['/resume','/personal-profile'].includes(location.pathname) ? '/preparation' : location.pathname,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...ids
    };
    if (location.pathname === '/resumes') {
      const id = next.resumeId ?? document.querySelector<HTMLElement>('.resume-management')?.dataset.resumeId ?? params.get('selected');
      if (id) { next.resumeId = id; next.page = '/preparation'; }
    }
    if (!next.workspaceId && ['/preparation','/workspace'].includes(location.pathname) && params.get('scope') !== 'general') {
      next.workspaceId = params.get('job');
    }
    const desired = Object.fromEntries(Object.entries(next).filter(([,value]) => value));
    return bound && sameObject(desired, bound) ? bindingFields(bound, true) : desired;
  }

  function describe(c: Binding) {
    const statusNames: Record<string,string> = {preparing:'准备投递',applied:'已投递',assessment:'笔试',interview:'面试',offer:'Offer',closed:'已结束'};
    if (c.page === '/preparation' && c.resumeName) return `当前简历：${c.resumeName}\n版本：${c.variantRevision ?? '未知'}`;
    if (c.applicationId) return `当前申请：${c.title ?? '名称未记录'}${c.company ? '（'+c.company+'）' : ''}\n当前状态：${statusNames[c.applicationStatus!] ?? c.applicationStatus ?? '未知'}`;
    if (c.title) return `${c.page === '/profile' ? '当前经历' : c.page === '/my-jobs' ? '当前分析岗位' : '当前岗位'}：${c.title}${c.company ? '\n所属公司：'+c.company : ''}`;
    return c.page === '/assistant' ? '全局会话（按需查询资料）' :
      (scenes[c.page]?.scope ?? '旧页面') + (pool ? '（未选岗位）' : location.pathname === '/roles' ? '' : jobRequired ? '（未选岗位）' : '（未选对象）');
  }

  function related(index: {sessions: Chat[]} | undefined, resolved: Binding | null, remembered: () => string | null) {
    const matches = index?.sessions.filter(chat => !global && resolved?.objectKey
      ? sessionContext(chat)?.objectKey === resolved.objectKey
      : agentScope(sessionContext(chat)) === agentScope(resolved)) ?? [];
    const saved = remembered();
    return matches.find(chat => chat.id === saved)?.id ??
      matches.sort((a,b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))[0]?.id ?? null;
  }

  return {resolve, describe, related};
}
