// @ts-check
// Keep each channel's existing public errors. Unknown details never replace
// the fallback copy displayed by the desktop client.
/** @type {Record<string, string>} */
const messages = {
  upgrade_required:'备份来自较新的数据版本，请升级应用后再恢复。',
  backup_task_running:'请等待当前 AI 任务结束后再恢复。',
  backup_checksum_mismatch:'备份校验失败，请选择完整的备份文件。',
  backup_size_limit:'备份超过安全容量上限。',
  restore_rollback_required:'恢复未完成，请重新启动应用以恢复原有资料。',
  backup_preview_required:'请先选择并预览备份。',
  backup_busy:'另一项本机操作正在进行，请稍后再试。'
};

/**
 * @param {string} name
 * @param {unknown} cause
 * @param {boolean} backupAction
 * @returns {{ok: false, error: string}}
 */
export function operationFailure(name, cause, backupAction) {
  const error = /** @type {NodeJS.ErrnoException} */ (cause);
  if (name==='system-save') return {ok: false, error: '设置未保存，请重试。'};
  if (name.startsWith('consent-')) return {ok: false, error: '授权未完成或已失效。请检查本次输入、价格与预算；未因此发送请求。'};
  if (name.startsWith('document-')) return {
    ok: false,
    error: /^(?:文件夹不可用|草稿已改变|请使用所选格式|写入失败|文件已写入|文件格式无效|导出记录无效。$|找不到这份导出记录。$|无法定位这个文件。$)/.test(error.message)
      ? error.message : '操作未完成，请检查文件夹权限后重试。'
  };
  if (backupAction) {
    const code = error.code ?? error.message;
    if(['ENOENT','EISDIR','ENOTDIR'].includes(code)) return {ok: false, error: '找不到备份文件或目标目录，请重新选择。'};
    if(['EPERM','EACCES','EBUSY'].includes(code)) return {ok: false, error: '文件被占用或无法读写，请检查权限后重试。'};
    if(code==='ENOSPC') return {ok: false, error: '磁盘空间不足，请腾出空间后重试。'};
    if(['backup_unknown_entry','backup_sensitive_field','backup_invalid_schema','backup_invalid_settings','sqlite_invalid'].includes(error.message)) return {ok: false, error: '备份包含不支持的数据结构或设置，请重新导出完整备份。'};
    if(['backup_invalid_json','backup_invalid_compression','backup_format_invalid','Z_BUF_ERROR','Z_DATA_ERROR'].includes(error.message)||['Z_BUF_ERROR','Z_DATA_ERROR'].includes(code)) return {ok: false, error: '备份为空、格式不对或文件不完整，请重新选择完整备份。'};
    if(error.message==='sqlite_upgrade_required') return {ok: false, error: '备份来自较新的岗位库，请升级应用后再恢复。'};
  }
  return { ok: false, error: messages[error.message] ?? '操作未完成，原有资料保持不变。请检查备份文件或磁盘权限后重试。' };
}
