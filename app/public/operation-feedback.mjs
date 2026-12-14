// A committed write tells us that storage changed, not what the user did.
export function withOperationFeedback(operation,args,result){
 if(!result || result.error || result.cancelled || result.canceled || result.saved!==true || result.message!=null)return result;
 const messages={
  delete_automation:'任务已删除',
  delete_run:'运行记录已删除',
  delete_missed_runs:'已清理错过的运行记录',
  toggle_automation:args.enabled?'任务已启用':'任务已暂停',
  save_automation:args.id?'任务已保存':'任务已创建',
  bind_mail_job:'邮件已关联岗位',
  link_mail:'邮件已关联岗位',
  unlink_mail:'已解除关联',
  mail_todo:'待办已保存',
  handle_mail:args.handled?'邮件已处理':'邮件已转为待处理',
  ignore_mail:args.ignored?'邮件已忽略':'邮件已恢复'
 };
 return Object.hasOwn(messages,operation)?{...result,message:messages[operation]}:result;
}
