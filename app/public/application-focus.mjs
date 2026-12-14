// Read-only projection. Dates describe plans, never proof that an action is unfinished.
export function plannedTime(value) {
  if (!value || typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const day = value.slice(0,10), midnight = Date.parse(day+'T00:00:00Z');
    if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0,10) !== day) return null;
  }
  const time = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value+'T23:59:59.999+08:00' : value);
  return Number.isFinite(time) ? time : null;
}
export function scheduledEvents(application, now = Date.now()) {
  return application.events.filter(event => ['assessment','interview'].includes(event.type)).flatMap(event => {
    const date = Object.hasOwn(event.metadata ?? {}, 'calendar_scheduled_at') ? event.metadata.calendar_scheduled_at : event.metadata?.due_at ?? event.occurred_at;
    const at = plannedTime(date);
    return at !== null && at >= now ? [{title:event.title,date,at,kind:'event',eventId:event.id,type:event.type}] : [];
  });
}
export function focusApplications(applications, now = Date.now()) {
  return applications.filter(record => record.status !== 'closed').map(record => {
    const at = record.next_action?.trim() ? plannedTime(record.next_action_due_at) : null;
    const next = record.next_action?.trim() ? {title:record.next_action,date:at !== null ? record.next_action_due_at : null,at,kind:'next'} : null;
    if (next && at !== null && at < now) return {record,...next,bucket:0};
    const events = scheduledEvents(record, now).sort((a,b) => a.at-b.at);
    const near = [...(next && at !== null && at >= now ? [next] : []),...events].filter(item => item.at <= now+48*3600000).sort((a,b) => a.at-b.at);
    return {record,...(near[0] ?? next ?? events[0] ?? {title:'尚未设置下一步',date:null,at:null,kind:'unset'}),bucket:near.length ? 1 : 2};
  }).sort((a,b) => a.bucket-b.bucket || (a.bucket<2 ? a.at-b.at : 0) || b.record.updated_at.localeCompare(a.record.updated_at) || a.record.id.localeCompare(b.record.id));
}
