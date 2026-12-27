// @ts-check
/**
 * @import {FactoryOptions, Services, ScreeningRequest, Selection, Entry, Runnable, Allowed, Admission, Preparation, PlanRecord, Task, Ticket, Sent} from "./product-contract.ts"
 * @import {PostOptions} from "./execution-contract.ts"
 * @import {Outcome} from "./ledger-contract.ts"
 */
import { createContextAuthority,inputDigest,createTransportContext,assertGovernanceRoot,validExecutionAuthorization } from './context.mjs';
import { createGovernanceController,describeWireRequest } from './controller.mjs';
import { openGovernanceLedger } from './ledger.mjs';
import { candidateContext,SCREEN_ACTION } from '../job-screening.mjs';
import { dirname,resolve } from 'node:path';

/** @param {number} pid */
const deadProcess = pid => {try{process.kill(pid,0);return false;}catch(error){return /** @type {NodeJS.ErrnoException} */ (error).code==='ESRCH';}};
/** @param {string} path */
const disabledAI = path => path==='/api/profile/tasks' ||
  ['/api/stage-a','/api/analyze','/api/update','/api/profile/import','/api/profile/analyze','/api/profile/answer','/api/profile/refresh',
    '/api/profile/proactive','/api/profile/replace-resume','/api/profile/preparation/generate','/api/profile/preparation/rewrite','/api/profile/roles/explore'].includes(path);
/** @param {ScreeningRequest} request */
const admittedRequest = request => {
  const address=/** @type {string} */ (request.socket?.remoteAddress);
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address))throw Error('governance_local_access_denied');
  const host=request.headers.host,origin=request.headers.origin;
  if(!host || !origin || origin!==`http://${host}` || !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host))throw Error('governance_origin_denied');
  if(request.method!=='POST'||request.url!==SCREEN_ACTION)throw Error('governance_action_denied');
};

// Server bootstrap only. No HTTP route accepts plans, meters, credentials or approval flags.
// Desktop mode selects an adapter; a separate verified grant must permit sending.
/** @param {FactoryOptions} options */
export function createProductGovernanceFactory({root,catalog,plans=[],verifyPlan=async()=>false,
  mockTransport,localLiveTransport,executionKind='MOCK',rootPolicy,getPlans,
  installationId='isolated-local-installation',now=Date.now,migrationCheck,allowDeniedTasks=false,observePreflight}=/** @type {FactoryOptions} */ ({})) {
  assertGovernanceRoot(root,rootPolicy);
  if(!['MOCK','LOCAL_LIVE'].includes(executionKind)||executionKind==='LOCAL_LIVE'&&!rootPolicy)throw Error('governance_execution_denied');
  const selectedTransport=executionKind==='MOCK'?mockTransport:localLiveTransport;
  return /** @param {Services} services */ ({authenticateLocal,store,planScreening}) => {
    if(dirname(resolve(store.sourceCacheDirectory))!==resolve(root))throw Error('governance_store_root_mismatch');
    const ledger=openGovernanceLedger({root,now,migrationCheck,rootPolicy});
    ledger.recoverDeadOwners(deadProcess);
    /** @type {WeakMap<object,Admission>} */
    const admissions=new WeakMap();
    /** @type {Map<string, Entry>} */
    const tasks=new Map();
    const proof={};
    /** @type {Set<string>} */
    const approvedHashes=new Set();
    let closing=false,closed=false,halted=ledger.pendingRecovery().some(row=>['DISPATCHING','UNKNOWN'].includes(row.state));
    const authority=createContextAuthority({root,now,rootPolicy,
      verifyLocalAccess:async request=>{
        admittedRequest(/** @type {ScreeningRequest} */ (request));const session=authenticateLocal(/** @type {ScreeningRequest} */ (request));
        return session?{installationId,sessionId:inputDigest(session.token),expiresAt:session.state.expiresAt}:null;
      },verifyOperatorApproval:async(value,hash)=>value===proof&&approvedHashes.has(hash)});
    const controller=createGovernanceController({authority,ledger,catalog,now});
    const records=()=> (getPlans?getPlans():plans).map(plan=>({...plan,spec:structuredClone(plan.spec)}));
    /** @param {string} error */
    const stopResult=error=>({ok:false,attempts:0,error,governanceStop:true});
    /** @param {Task} task */
    const entryFor=task=>{
      const entry=tasks.get(task?.task_id);
      if(!entry || !entry.active || task.owner!==entry.owner || inputDigest(task.governance)!==inputDigest(entry.metadata))throw Error('governance_task_untrusted');
      return entry;
    };
    const maybeClose=()=>{if(closing&&!closed&&[...tasks.values()].every(t=>!t.inflight)){controller.stop();ledger.close();closed=true;}};
    /** @param {string} taskId */
    const interrupt=taskId=>{
      const entry=tasks.get(taskId);if(!entry)return;entry.active=false;
      for(const ticket of entry.tickets) {
        const row=controller.read(ticket);
        if(row.state==='DISPATCHING')controller.failUnknown(ticket,'task_interrupted');
        else if(row.state==='RESERVED')controller.cancelUnsent(ticket);
      }
    };
    /** @param {() => Task} getTask @param {Sent} handle @param {AbortSignal} signal */
    const validateExecutionAdmission=async(getTask,handle,signal)=>{
      const entry=/** @type {Runnable} */ (entryFor(getTask()));assertGovernanceRoot(root,rootPolicy);
      if(entry!==handle.entry||handle.finished||closing||halted||!authenticateLocal(entry.request))throw Error('governance_transport_denied');
      signal.throwIfAborted();
      if(await verifyPlan(structuredClone(entry.record.spec))!==true)throw Error('governance_authorization_denied');
      const metadata=entry.record.providerMetadata??{provider:entry.spec.provider,model:entry.spec.model,endpoint:entry.spec.endpoint};
      const current=await planScreening(entry.key,entry.input,metadata);
      if(!entry.contentDigest||current.contentDigest!==entry.contentDigest||
          entry.spec.executionKind==='LOCAL_LIVE'&&entry.record.contentDigest!==entry.contentDigest)throw Error('governance_input_changed');
      const {inspection,binding}=describeWireRequest(handle.wire);
      if(handle.wire.provider!==entry.spec.provider||handle.wire.endpoint!==entry.spec.endpoint||inspection.model!==entry.spec.model||
          !entry.spec.bindings.some(expected=>Object.entries(binding).every(([field,value])=>expected[field]===value))||
          !current.wires.some(wire=>describeWireRequest(wire).inspection.requestHash===inspection.requestHash))throw Error('governance_input_changed');
      if(await verifyPlan(structuredClone(entry.record.spec))!==true)throw Error('governance_authorization_denied');
      // Reuse the locked quote arithmetic; never update rates or release holds here.
      const quote=catalog.quote({request:inspection,priceId:entry.record.priceId,ruleId:entry.record.ruleId,
        modelRevision:entry.record.modelRevision,meter:entry.record.meterForRequest?.(inspection),
        mode:entry.spec.mode==='BOUNDED_RISK'?'LIMITED_RISK':'STRICT',riskAcceptance:entry.record.riskForRequest?.(inspection)});
      if(quote.status!=='QUOTED'||inputDigest(quote)!==inputDigest(controller.read(handle.ticket).body.quote))throw Error('governance_budget_changed');
      entryFor(getTask());signal.throwIfAborted();
      return true;
    };
    return Object.freeze({
      /** @param {ScreeningRequest} request */
      allowRequest(request) {assertGovernanceRoot(root,rootPolicy);return request.method!=='POST'||!disabledAI(request.url);},
      /** @param {ScreeningRequest} request @param {Selection} selection @returns {Promise<object>} */
      async admit(request,{key,input,run}) {
        if(closing||halted)throw Error('governance_closed_or_recovery_required');admittedRequest(request);
        const principal=await authority.authenticate(request);
        const candidate=candidateContext(await store.read(key));
        const size={economy:5,balanced:8,coverage:10}[input.mode];
        if(!size || input.confirmed!==true || !run.rows.length)throw Error('governance_input_denied');
        if(typeof planScreening!=='function')throw Error('governance_planner_unavailable');
        /** @type {PlanRecord | undefined} */
        let record;
        /** @type {string[]} */
        let chunks=[];
        /** @type {string | undefined} */
        let contentDigest;
        let knownProposal=false;
        for(const proposal of records()){
          if(proposal.spec.phase!=='Phase4B'||proposal.spec.capability!=='LIGHTWEIGHT'||proposal.spec.trigger!=='USER'||
            !proposal.spec.bindings.every(b=>b.candidateHash===inputDigest(candidate)))continue;
          knownProposal=knownProposal||await verifyPlan(structuredClone(proposal.spec))===true;
          const preview=await planScreening(key,input,proposal.providerMetadata??{provider:proposal.spec.provider,model:proposal.spec.model,endpoint:proposal.spec.endpoint});
          if(!preview.wires.length)throw Error('governance_no_pending_requests');
          if(preview.bindings.length&&preview.bindings.length===proposal.spec.bindings.length&&preview.bindings.every((binding,index)=>
            Object.entries(binding).every(([field,value])=>proposal.spec.bindings[index][field]===value))){
            record=proposal;chunks=preview.bindings.map(binding=>binding.jdHash);contentDigest=preview.contentDigest;break;
          }
        }
        // Preserve the existing readable failed-task outcome for a changed wire.
        // This admission has no grant or intents and cannot reserve/send.
        if(!record && (allowDeniedTasks||knownProposal)) {
          const handle=Object.freeze(Object.create(null));admissions.set(handle,{principal,request,key,chunks,spec:null,record:null});return handle;
        }
        if(!record || record.spec.executionKind!==executionKind || !validExecutionAuthorization({...record.spec,root},rootPolicy) || typeof selectedTransport!=='function' ||
            await verifyPlan(structuredClone(record.spec))!==true)throw Error('governance_authorization_denied');
        const spec={...record.spec,root,taskBindingMode:'SERVER_ONCE',bindings:record.spec.bindings.map(b=>({...b,taskId:'SERVER_ONCE'}))};
        approvedHashes.add(inputDigest(spec));const approval=await authority.approval(principal,proof,spec);controller.register(approval);
        const handle=Object.freeze(Object.create(null));admissions.set(handle,{principal,record,spec,request,key,chunks,contentDigest,
          input:structuredClone(input)});return handle;
      },
      /** @param {object} admission @param {Task} task */
      async bindTask(admission,task) {
        const value=admissions.get(admission);if(!value || closing || task.task_type!==SCREEN_ACTION)throw Error('governance_admission_missing');
        /** @type {Map<string, object>} */
        const intents=new Map();
        const claims=[];
        for(const binding of (value.spec?.bindings??[]).filter(b=>value.chunks.includes(b.jdHash))) {
          const current={...binding,taskId:task.task_id};
          const intent=authority.intent(value.principal,{trigger:'USER',capability:'LIGHTWEIGHT',binding:current,operationId:task.task_id+':'+binding.inputHash});
          const trusted=authority.inspectIntent(intent);
          claims.push({authorizationId:/** @type {Allowed} */ (value).spec.id,sampleId:binding.sampleId,taskId:task.task_id,intentId:trusted.intentId});
          intents.set(binding.inputHash,intent);
        }
        if(claims.length)ledger.claimTasks(claims);
        const metadata={version:1,authorizationId:value.spec?.id??null,taskId:task.task_id,action:SCREEN_ACTION};
        tasks.set(task.task_id,{...value,metadata,owner:task.owner,intents,active:true,inflight:0,tickets:[]});return metadata;
      },
      /** @param {Task} task */
      assertRunnable(task) {entryFor(task);},
      /** @param {Task} task */
      canApplyResult(task) {try{entryFor(task);return !closing;}catch{return false;}},
      interruptTask:interrupt,
      /** @param {Task} task */
      observeInterruptedTask(task) {if(tasks.has(task.task_id))interrupt(task.task_id);},
      /** @param {Task} task */
      taskFailed(task) {interrupt(task.task_id);},
      /** @param {() => Task} getTask */
      semanticHooks(getTask) {
        return {
          /** @param {{stage:string}} action */
          assertAction({stage}) {if(stage!=='JOB_SIMPLE_CLASSIFICATION'||halted||closing)throw Error('governance_capability_denied');entryFor(getTask());},
          /** @param {Preparation} options @returns {Ticket} */
          prepare({stage,provider,serializedBody,endpoint,attempt}) {
            if(stage!=='JOB_SIMPLE_CLASSIFICATION'||attempt!==1||closing||halted)throw Error('governance_capability_denied');
            const entry=entryFor(getTask());assertGovernanceRoot(root,rootPolicy);
            if(!authenticateLocal(entry.request))throw Error('governance_session_expired');
            const wire={provider:/** @type {string} */ (provider.provider??provider.id),endpoint,serializedBody,serializerVersion:'production-semantic-v1'};
            const {inspection,binding}=describeWireRequest(wire),intent=entry.intents.get(inspection.requestHash);
            // Server-only, hash-only observation before authorization/reservation; grants cannot come from this callback.
            observePreflight?.(Object.freeze({inspection,binding,taskId:getTask().task_id,authorizationId:entry.spec?.id??null,
              liveApproved:entry.spec?.liveApproved===true,phase:'PREFLIGHT',blocked:!intent}));
            if(!intent)throw Error('governance_input_changed');
            const record=/** @type {Runnable} */ (entry).record;
            const ticket=controller.prepare({intent,authorizationId:/** @type {Runnable} */ (entry).spec.id,wire,priceId:record.priceId,ruleId:record.ruleId,
              modelRevision:record.modelRevision,meter:record.meterForRequest?.(inspection),riskAcceptance:record.riskForRequest?.(inspection)});
            entry.tickets.push(ticket);return {entry,ticket,wire,sent:false,finished:false};
          },
          /** @param {Ticket} handle */
          dispatch(handle) {entryFor(getTask());const permit=controller.dispatch(handle.ticket);handle.requestId=permit.requestId;handle.sent=true;handle.entry.inflight++;},
          /** @param {string} endpoint @param {PostOptions} options @param {Sent} handle */
          transport(endpoint,options,handle) {
            const entry=entryFor(getTask());assertGovernanceRoot(root,rootPolicy);
            if(!handle?.sent||handle.finished||handle.entry!==entry||!authenticateLocal(entry.request)||
              endpoint!==handle.wire.endpoint||options.body!==handle.wire.serializedBody||options.method!=='POST')throw Error('governance_transport_denied');
            const context=createTransportContext({root,rootPolicy,executionKind:/** @type {Runnable} */ (entry).spec.executionKind,
              instanceId:installationId,endpoint,serializedBody:options.body,
              revalidate:()=>validateExecutionAdmission(getTask,handle,options.signal),
              claim:()=>{
                entryFor(getTask());
                if(handle.finished||closing||halted||!authenticateLocal(entry.request))throw Error('governance_session_expired');
                options.signal.throwIfAborted();
                return ledger.claimTransport(handle.requestId,{taskId:getTask().task_id,inspection:describeWireRequest(handle.wire).inspection});
              }});
            return /** @type {NonNullable<FactoryOptions["mockTransport"]>} */ (selectedTransport)(endpoint,options,context);
          },
          /** @param {Sent} handle @param {Outcome} outcome */
          finish(handle,{responseModel,usage,success,failureReason}) {
            const settled=controller.finish(handle.ticket,{responseModel,usage,success:success&&handle.entry.active,failureReason});
            handle.finished=true;handle.entry.inflight--;
            const permit=handle.entry.active&&settled.status==='SETTLED'&&!settled.receipt.stopFurtherRequests;
            if(!permit)halted=true;
            maybeClose();return {permit,requestId:settled.requestId};
          },
          /** @param {Ticket | undefined} handle */
          fail(handle) {
            halted=true;
            if(handle&&!handle.finished) {
              const row=controller.read(handle.ticket);
              if(row.state==='DISPATCHING')controller.failUnknown(handle.ticket,'provider_transport_unknown');
              else if(row.state==='RESERVED')controller.cancelUnsent(handle.ticket);
              if(handle.sent)handle.entry.inflight--;handle.finished=true;maybeClose();
            }
            return stopResult('governance_stopped');
          },
          /** @param {Ticket} handle @param {string} raw */
          late(handle,raw) {
            if(!handle?.requestId)return;
            let body;try{body=JSON.parse(raw);}catch{return;}
            const repository=closed?openGovernanceLedger({root,now,rootPolicy}):ledger;
            try{
              const row=repository.read(handle.requestId);
              if(row.state!=='UNKNOWN')return;
              const receipt=catalog.reconcile({quote:row.body.quote,responseModel:body.model,usage:body.usage});
              repository.settle(row.id,receipt,{success:false,failureReason:'late_response_no_commit'});
            }finally{if(closed)repository.close();}
          },
        };
      },
      close() {closing=true;for(const id of tasks.keys())interrupt(id);maybeClose();},
    });
  };
}
