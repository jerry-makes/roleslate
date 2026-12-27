// @ts-check
import { explorationFromOutput, presentRoleState, explorationSnapshot } from './role-exploration.mjs';

// Called after the shared profile authentication and workspace scope checks.
// Keep the claim after both reads and check it before interpreting model output.
/** @param {import('./discovery-contract.ts').RoleRequest} ports */
export async function serveRoleRequest({request,key,store,readJson,exploreRoles,claimProfileOperation,respond}){
  if (request.method === "GET" && request.url === "/api/profile/roles") {
    const [roles,profile]=await Promise.all([store.readRoles(key),store.read(key)]);
    respond(200,{roles:presentRoleState(roles,profile)}); return;
  }
  if (request.method === "POST" && request.url === "/api/profile/roles/edit") {
    const input = await readJson(request);
    const roles=await store.editRoles(key,input.operation,input.data);
    respond(200,{roles:presentRoleState(roles,await store.read(key))}); return;
  }
  if (request.method === "POST" && request.url === "/api/profile/roles/explore") {
    const options = await readJson(request), current = await store.read(key);
    const snapshot = explorationSnapshot(current), isCurrent = claimProfileOperation(key,'exploration');
    const result = await exploreRoles(current, options);
    if (!isCurrent()) { respond( 409, { error: "superseded_request" }); return; }
    if (!result.ok) { respond( 502, { error: "exploration_unavailable", attempts: result.attempts }); return; }
    const latest = explorationFromOutput(current, result.value, result.input);
    const roles = await store.commitExploration(key, latest, snapshot);
    respond(200,{roles:presentRoleState(roles,current)}); return;
  }
  respond( 404, { error: "not_found" }); return;
}
