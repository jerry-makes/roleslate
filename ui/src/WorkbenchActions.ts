import {workbenchRoute as route} from '../../app/public/workbench-paths.mjs';

type Action =
  | 'read_mail' | 'link_mail' | 'unlink_mail' | 'bind_mail_job'
  | 'mail_todo' | 'ignore_mail' | 'correct_mail' | 'handle_mail'
  | 'save_automation' | 'toggle_automation' | 'delete_automation'
  | 'delete_missed_runs' | 'delete_run';

type Args = Record<string, unknown> & { mailId?: string; stageId?: string; timePurpose?: string };
type Proposal = {
  revision: string;
  scheduleConfirmation?: string | null;
  preview: Record<string, string>;
};
type Confirmation = {
  title: string; confirmLabel: string; danger?: boolean;
  copyId?: 'P079' | 'P080'; copyValues?: { context: [string, string][] };
};

interface Ports<Result, Feedback> {
  isMail: boolean;
  detail(): { id: string; targetVersion?: string } | null;
  api(path: typeof route.preview, body: { action: Action; args: Args; targetVersion?: string }): Promise<Proposal>;
  api(path: typeof route.action, body: {
    action: Action; args: Args; expectedRevision: string; confirmed: true; scheduleConfirmation?: string | null;
  }): Promise<Result>;
  confirmAction(text: string, options: Confirmation): Promise<boolean>;
  date(value: string): string;
  emit(event: 'career-data-changed' | 'mail-events-updated'): void;
  feedback(action: Action, args: Args, result: Result): Feedback;
}

export function createWorkbenchActions<Result, Feedback>(ports: Ports<Result, Feedback>) {
  const { api, date, confirmAction, feedback, emit } = ports;

  async function performAction(action: Action, args: Args, targetVersion?: string) {
    const proposal = await api(route.preview, { action, args, targetVersion });
    if (proposal.scheduleConfirmation && !await confirmAction(
      '将按计划通过 ' + proposal.preview.汇总模型 + ' 汇总岗位。发送岗位编号、标题、公司和城市，可能产生费用。',
      { title: '启用这项计划？', confirmLabel: '启用计划', danger: false }
    )) return false;

    if (action === 'mail_todo' && args.stageId && args.timePurpose === 'start') {
      const { 轮次, 原时间, 新时间 } = proposal.preview;
      if (原时间 !== '未设置' && 原时间 !== 新时间 && !await confirmAction(
        '将' + 轮次 + '由 ' + date(原时间) + ' 改为 ' + date(新时间) + '。岗位进度和日程将一起更新。',
        {
          copyId: 'P079',
          copyValues: { context: [['轮次', 轮次], ['原时间', date(原时间)], ['新时间', date(新时间)]] },
          title: '更新本轮时间？', confirmLabel: '更新本轮时间', danger: false
        }
      )) return false;
    }

    if (action === 'delete_automation' && !await confirmAction(
      '将删除此任务及其执行计划，无法恢复。已有邮件、岗位和日程不会删除。',
      { copyId: 'P080', title: '删除自动化任务？', confirmLabel: '确认删除任务' }
    )) return false;

    const result = await api(route.action, {
      action, args, expectedRevision: proposal.revision, confirmed: true,
      scheduleConfirmation: proposal.scheduleConfirmation
    });
    emit('career-data-changed');
    if (['correct_mail', 'handle_mail', 'mail_todo', 'ignore_mail'].includes(action)) {
      emit('mail-events-updated');
    }
    return feedback(action, args, result);
  }

  let mailMutations: Promise<unknown> = Promise.resolve();
  return function perform(action: Action, args: Args, targetVersion?: string) {
    if (!ports.isMail) return performAction(action, args, targetVersion);
    // Capture the visible message version before waiting for older writes.
    if (action !== 'read_mail') {
      const detail = ports.detail();
      if (detail?.id === args.mailId) targetVersion ??= detail!.targetVersion;
    }
    const result = mailMutations.then(() => performAction(action, args, targetVersion));
    mailMutations = result.catch(() => {});
    return result;
  };
}
