// @ts-check
/** @import {WorkspacePorts} from './workspace-ports.ts' */

/** @param {{url?:string,method?:string}} request */
export function workspaceAction({url,method}){
  if(url==='/api/profile/workspaces'){
    if(method==='GET')return 'list';
    if(method==='POST')return 'create';
  }
  if(method==='POST'){
    if(url==='/api/profile/delete-workspace')return 'delete';
    if(url==='/api/profile/workspaces/edit')return 'edit';
  }
  return null;
}

/** @param {NonNullable<ReturnType<typeof workspaceAction>>} operation
 * @param {WorkspacePorts} ports */
export async function serveWorkspace(operation,ports){
  const {key,store,readJson,respond,inWorkspace,claimProfileOperation,forgetJob}=ports;
  if(operation==='list'){
    const items = await store.migrate(key);
    respond(200, { workspaces: items.map((item) => ({ id: item.id, title: item.title,
      company: item.company, jdText: item.jdText, created_at: item.created_at, updated_at: item.updated_at,
      origin_opportunity_id:item.origin_opportunity_id??null,origin_opportunity_version:item.origin_opportunity_version??null,
      advice: item.job?.session.committedAnalysis.decision?.applicationAdvice ?? null,
      needsUpdate: !!item.job?.session.committedAnalysis.stale,
      resumeStatus: item.variant ? item.variant.needsCheck ? "needs_check" : item.variant.status : null })) }); return;
  }
  if(operation==='create'){
    const input = await readJson();
    const roles = input.role_direction_id ? await store.readRoles(key) : null;
    const direction = roles && [...roles.saved, ...(roles.latest?.directions ?? []), ...(roles.unbookmarked ?? [])]
      .find((item) => item.id === input.role_direction_id);
    if (input.role_direction_id && !direction) { respond(400, { error: "role_direction_unavailable" }); return; }
    const item = await store.createWorkspace(key, { jdText: /** @type {string} */ (input.jdText), title: input.title,
      company: input.company, ...(direction ? { roleDirectionContext: { id: direction.id, name: direction.name } } : {}) });
    respond(201, { workspace: item }); return;
  }
  // Deletion supersedes pending work before removing its commit target.
  // An edit must first pass validation; a failed edit keeps the job alive.
  if(operation==='delete'){
    const input = await readJson();
    await inWorkspace(input.workspace_id, async () => {
      claimProfileOperation(key); await store.deleteWorkspace(key, input.workspace_id);
      forgetJob(key);
    });
    respond(200, { deleted: true }); return;
  }
  if(operation==='edit'){
    const input = await readJson();
    const item = await store.editWorkspace(key, input.workspace_id, input);
    await inWorkspace(item.id, async () => { claimProfileOperation(key); forgetJob(key); });
    respond(200, { workspace: item }); return;
  }
}
