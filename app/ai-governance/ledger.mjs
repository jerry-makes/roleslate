// @ts-check
/**
 * @import {DatabaseOptions,TaskClaim,Reserve,LedgerGrant,Claimed,LedgerRow,Charge,Account,Hold,AuditRow,Receipt} from "./ledger-contract.ts"
 * @import {Grant, Binding} from "./execution-contract.ts"
 */
import Database from 'better-sqlite3';
import { mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateBinding, inputDigest,assertGovernanceRoot,validExecutionAuthorization } from './context.mjs';

/** @param {unknown} value */
const money = value => {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) throw Error('invalid_money');
  return BigInt(value);
};
const encode = JSON.stringify, decode = JSON.parse;
/** @param {number} ms */
const dayKey = ms => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
/** @param {number} n */
const positive = n => Number.isSafeInteger(n) && n > 0;
/** @param {string} reason */
const safeReason = reason => /^[a-z0-9_]{1,100}$/.test(reason ?? '') ? reason : 'operation_failed';
const HASH = /^[a-f0-9]{64}$/;

// Independent governance DB; never opens/migrates the product SQLite or historical evaluation journals.
// No HTTP/public route. Only the coordinator supplies authenticated identities to this storage interface.
/** @param {DatabaseOptions} options */
export function openGovernanceLedger({ root, now = Date.now, migrationCheck = () => {},rootPolicy }) {
  root = resolve(root); assertGovernanceRoot(root,rootPolicy);
  mkdirSync(root,{recursive:true}); assertGovernanceRoot(root,rootPolicy);
  const path = join(root,'ai-governance.sqlite');
  const existed = existsSync(path);
  const db = new Database(path);
  try {
    db.pragma('foreign_keys=ON'); db.pragma('busy_timeout=5000'); db.pragma('journal_mode=WAL'); db.pragma('synchronous=FULL');
    const version = /** @type {number} */ (db.pragma('user_version',{simple:true}));
    if (![0,1,2].includes(version) || existed && version === 0) throw Error('governance_schema_unknown');
    if (version === 0) db.transaction(() => {
      db.exec(`
        CREATE TABLE grants(id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body)), hash TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('ACTIVE','REVOKED','PAUSED')));
        CREATE TABLE intents(id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body)), hash TEXT NOT NULL);
        CREATE TABLE accounts(id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('REQUEST','TASK','BATCH','DAY','GLOBAL')), currency TEXT NOT NULL CHECK(currency IN ('CNY','USD')),
          limit_nano TEXT NOT NULL CHECK(length(limit_nano)>0 AND limit_nano NOT GLOB '*[^0-9]*'),
          held_nano TEXT NOT NULL DEFAULT '0' CHECK(length(held_nano)>0 AND held_nano NOT GLOB '*[^0-9]*'),
          spent_nano TEXT NOT NULL DEFAULT '0' CHECK(length(spent_nano)>0 AND spent_nano NOT GLOB '*[^0-9]*'),
          max_requests INTEGER NOT NULL CHECK(max_requests>0), attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0 AND attempts<=max_requests));
        CREATE TABLE requests(id TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES grants(id), batch_id TEXT NOT NULL, intent_id TEXT NOT NULL REFERENCES intents(id),
          task_id TEXT NOT NULL, principal_id TEXT NOT NULL, capability TEXT NOT NULL, sample_id TEXT NOT NULL, input_hash TEXT NOT NULL,
          state TEXT NOT NULL CHECK(state IN ('CREATED','AUTHORIZED','RESERVED','DISPATCHING','SUCCEEDED','FAILED','UNKNOWN','CANCELLED_UNSENT')),
          billing_state TEXT NOT NULL CHECK(billing_state IN ('UNRESERVED','HELD','SETTLED','UNKNOWN','RELEASED')), owner TEXT,
          body TEXT NOT NULL CHECK(json_valid(body)), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
          UNIQUE(grant_id,sample_id), UNIQUE(intent_id,sample_id), UNIQUE(batch_id,capability,input_hash));
        CREATE TABLE reservations(request_id TEXT NOT NULL REFERENCES requests(id), account_id TEXT NOT NULL REFERENCES accounts(id), amount_nano TEXT NOT NULL CHECK(length(amount_nano)>0 AND amount_nano NOT GLOB '*[^0-9]*'),
          PRIMARY KEY(request_id,account_id));
        CREATE TABLE audit(seq INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT, event TEXT NOT NULL, at INTEGER NOT NULL, metadata TEXT NOT NULL);
        CREATE TABLE owners(id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('ACTIVE','STOPPED','INTERRUPTED')));
        CREATE TRIGGER grant_body_immutable BEFORE UPDATE OF id,body,hash ON grants BEGIN SELECT RAISE(ABORT,'immutable_authorization'); END;
        CREATE TRIGGER intent_immutable BEFORE UPDATE ON intents BEGIN SELECT RAISE(ABORT,'immutable_intent'); END;
        CREATE TRIGGER audit_append_only_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
        CREATE TRIGGER audit_append_only_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
        CREATE TRIGGER authorization_attempt_cap BEFORE INSERT ON requests WHEN
          (SELECT count(*) FROM requests WHERE grant_id=NEW.grant_id)>=(SELECT json_extract(body,'$.maxRequests') FROM grants WHERE id=NEW.grant_id)
          BEGIN SELECT RAISE(ABORT,'authorization_attempt_limit'); END;
        CREATE TRIGGER request_transition BEFORE UPDATE OF state ON requests WHEN NOT (
          OLD.state=NEW.state OR OLD.state='CREATED' AND NEW.state='AUTHORIZED' OR
          OLD.state='AUTHORIZED' AND NEW.state='RESERVED' OR
          OLD.state='RESERVED' AND NEW.state IN ('DISPATCHING','CANCELLED_UNSENT') OR
          OLD.state='DISPATCHING' AND NEW.state IN ('SUCCEEDED','FAILED','UNKNOWN') OR
          OLD.state='UNKNOWN' AND NEW.state IN ('SUCCEEDED','FAILED'))
          BEGIN SELECT RAISE(ABORT,'invalid_request_transition'); END;
        PRAGMA user_version=1;`);
    }).immediate();
    if(db.pragma('user_version',{simple:true})===1)db.transaction(()=>{
      db.exec(`CREATE TABLE task_claims(grant_id TEXT NOT NULL REFERENCES grants(id),sample_id TEXT NOT NULL,task_id TEXT NOT NULL,intent_id TEXT NOT NULL,created_at INTEGER NOT NULL,
        PRIMARY KEY(grant_id,sample_id),UNIQUE(task_id,sample_id));
        ALTER TABLE owners ADD COLUMN process_id INTEGER;
        CREATE TRIGGER claim_immutable BEFORE UPDATE ON task_claims BEGIN SELECT RAISE(ABORT,'immutable_task_claim'); END;`);
      migrationCheck();db.pragma('user_version=2');
    }).immediate();
    if (db.pragma('quick_check',{simple:true}) !== 'ok') throw Error('governance_integrity_failed');
  } catch (error) { db.close(); throw error; }
  let closed = false;
  const check = () => { if (closed) throw Error('ledger_closed'); assertGovernanceRoot(root,rootPolicy); };
  /** @template T @param {() => T} fn @returns {T} */
  const transaction = fn => { check(); return db.transaction(fn).immediate(); };
  /** @param {string|null} id @param {string} event @param {unknown} [metadata] */
  const audit = (id,event,metadata={}) => db.prepare('INSERT INTO audit(request_id,event,at,metadata) VALUES(?,?,?,?)').run(id,event,now(),encode(metadata));
  /** @param {string} id @returns {Grant} */
  const grantRow = id => {
    const row = /** @type {LedgerGrant | undefined} */ (db.prepare('SELECT * FROM grants WHERE id=?').get(id));
    if (!row || row.status !== 'ACTIVE') throw Error('authorization_inactive');
    const spec = /** @type {Grant} */ (decode(row.body));
    if (spec.expiresAt <= now()) throw Error('authorization_expired');
    return spec;
  };
  /** @param {string} id */
  const requestRow = id => { const row=/** @type {LedgerRow | undefined} */ (db.prepare('SELECT * FROM requests WHERE id=?').get(id)); if(!row)throw Error('request_not_found'); return row; };
  /** @param {{id:string}} row @param {LedgerRow["state"]} state @param {LedgerRow["billing_state"]} billingState @param {Charge} body */
  const update = (row,state,billingState,body) => db.prepare('UPDATE requests SET state=?,billing_state=?,body=?,updated_at=? WHERE id=?').run(state,billingState,encode(body),now(),row.id);
  /** @param {string} id */
  const reservations = id => /** @type {Hold[]} */ (db.prepare('SELECT r.*,a.held_nano,a.spent_nano,a.limit_nano FROM reservations r JOIN accounts a ON a.id=r.account_id WHERE request_id=?').all(id));
  /** @param {LedgerRow} row @param {string} reason */
  const heldUnknown = (row,reason) => {
    const body=/** @type {Charge} */ (decode(row.body)); update(row,'UNKNOWN','UNKNOWN',{...body,failureReason:safeReason(reason)});
    db.prepare("UPDATE grants SET status='PAUSED' WHERE id=?").run(row.grant_id); audit(row.id,'UNKNOWN',{reason:safeReason(reason)});
  };
  /** @param {TaskClaim[]} claims */
  const claimTasks = claims => transaction(()=>{
    if(!Array.isArray(claims)||!claims.length)throw Error('task_claim_denied');
    for(const {authorizationId,sampleId,taskId,intentId} of claims){
      const spec=grantRow(authorizationId),binding=spec.bindings.find(b=>b.sampleId===sampleId);
      if(spec.taskBindingMode!=='SERVER_ONCE' || binding?.taskId!=='SERVER_ONCE' || !taskId || !intentId)throw Error('task_claim_denied');
      db.prepare('INSERT INTO task_claims VALUES(?,?,?,?,?)').run(authorizationId,sampleId,taskId,intentId,now());
      audit(null,'TASK_CLAIMED',{authorizationId,sampleId,taskId,intentId});
    }
  });
  return Object.freeze({
    path,
    /** @param {string} id */
    inspectAuthorization(id) {
      check();const row=/** @type {LedgerGrant | undefined} */ (db.prepare('SELECT * FROM grants WHERE id=?').get(id));
      if(!row)return null;
      return {id:row.id,status:row.status,expired:/** @type {Grant} */ (decode(row.body)).expiresAt<=now(),spec:/** @type {Grant} */ (decode(row.body)),
        claims:/** @type {Claimed[]} */ (db.prepare('SELECT sample_id,task_id,intent_id FROM task_claims WHERE grant_id=?').all(id))};
    },
    /** @param {Grant} spec */
    registerAuthorization(spec) { return transaction(() => {
      if (!spec || spec.root !== root || !validExecutionAuthorization(spec,rootPolicy) || !spec.id || !spec.batchId || !spec.principalId ||
          spec.trigger !== 'USER' || spec.capability !== 'LIGHTWEIGHT' || !spec.provider || !spec.model || !spec.endpoint ||
          !['STRICT_BOUND','BOUNDED_RISK'].includes(spec.mode) || !['CNY','USD'].includes(spec.currency) ||
          !Number.isSafeInteger(spec.expiresAt) || spec.expiresAt <= now() || !positive(spec.maxRequests) || !positive(spec.concurrency) ||
          !spec.budgets || !Array.isArray(spec.bindings) || spec.bindings.length !== spec.maxRequests ||
          new Set(spec.bindings.map(b=>b.sampleId)).size !== spec.bindings.length) throw Error('invalid_authorization');
      for(const binding of spec.bindings)validateBinding(binding);
      for(const scope of ['request','task','batch','day','global']) {
        const b=spec.budgets[scope]; if(!b || money(b.limitNano)<=0n || !positive(b.maxRequests))throw Error('invalid_budget');
      }
      if (spec.mode==='BOUNDED_RISK' && (spec.riskAcceptance?.accepted!==true || !spec.riskAcceptance.reference))throw Error('risk_authorization_required');
      const body=encode(spec),hash=inputDigest(spec),prior=/** @type {LedgerGrant | undefined} */ (db.prepare('SELECT * FROM grants WHERE id=?').get(spec.id));
      if(prior) { if(prior.hash!==hash)throw Error('authorization_id_conflict');return prior.id; }
      db.prepare("INSERT INTO grants VALUES(?,?,?,'ACTIVE')").run(spec.id,body,hash);audit(null,'AUTHORIZATION_REGISTERED',{authorizationId:spec.id}); return spec.id;
    }); },
    /** @param {string} id */
    revokeAuthorization(id) { return transaction(()=>{if(!db.prepare("UPDATE grants SET status='REVOKED' WHERE id=?").run(id).changes)throw Error('authorization_not_found');audit(null,'AUTHORIZATION_REVOKED',{authorizationId:id});}); },
    claimTasks,
    /** @param {TaskClaim} claim */
    claimTask(claim) {return claimTasks([claim]);},
    /** @param {Reserve} input */
    reserve({authorizationId,intent,inspection,quote}) { return transaction(()=>{
      const spec=grantRow(authorizationId); validateBinding(intent.binding);
      if(/** @type {{n:number}} */ (db.prepare("SELECT count(*) n FROM requests WHERE principal_id=? AND billing_state='UNKNOWN'").get(spec.principalId)).n)throw Error('principal_cost_unknown');
      if (intent.root!==root || intent.expiresAt<=now() || intent.trigger!=='USER' || intent.principalId!==spec.principalId || intent.capability!==spec.capability)throw Error('intent_denied');
      const binding=/** @type {Binding} */ (spec.bindings.find(b=>b.sampleId===intent.binding.sampleId));
      let expected=binding;
      if(spec.taskBindingMode==='SERVER_ONCE') {
        const claim=/** @type {Claimed | undefined} */ (db.prepare('SELECT * FROM task_claims WHERE grant_id=? AND sample_id=?').get(spec.id,intent.binding.sampleId));
        if(!claim || claim.task_id!==intent.binding.taskId || claim.intent_id!==intent.intentId)throw Error('task_claim_mismatch');
        expected={...binding,taskId:claim.task_id};
      }
      if(!expected || encode(expected)!==encode(intent.binding))throw Error('input_identity_mismatch');
      if(inspection.requestHash!==binding.inputHash || inspection.provider!==spec.provider || inspection.model!==spec.model || inspection.endpoint!==spec.endpoint ||
          quote.status!=='QUOTED' || quote.requestHash!==inspection.requestHash || quote.currency!==spec.currency ||
          quote.mode!==(spec.mode==='STRICT_BOUND'?'STRICT':'LIMITED_RISK') || quote.versions.versionHash!==spec.accountingVersionHash ||
          !HASH.test(binding.promptVersion) || !HASH.test(binding.schemaVersion))throw Error('request_binding_denied');
      if (spec.mode==='STRICT_BOUND' && (quote.boundNano===null || quote.outputBoundVerified!==true || quote.estimateNano!==null))throw Error('strict_proof_required');
      if (spec.mode==='BOUNDED_RISK' && (quote.estimateNano===null || quote.boundNano!==null || /** @type {NonNullable<Grant["riskAcceptance"]>} */ (spec.riskAcceptance).requestHashes?.includes(inspection.requestHash)!==true))throw Error('risk_request_denied');
      const amount=money(quote.reserveNano); if(amount<=0n)throw Error('reservation_invalid');
      const existing=/** @type {{hash:string} | undefined} */ (db.prepare('SELECT hash FROM intents WHERE id=?').get(intent.intentId)),ih=inputDigest(intent);
      if(existing && existing.hash!==ih)throw Error('intent_identity_conflict');
      if(!existing)db.prepare('INSERT INTO intents VALUES(?,?,?)').run(intent.intentId,encode(intent),ih);
      const live=/** @type {{n:number}} */ (db.prepare("SELECT count(*) n FROM requests WHERE grant_id=? AND state IN ('RESERVED','DISPATCHING')").get(spec.id)).n;
      if(live>=spec.concurrency)throw Error('authorization_concurrency_limit');
      if(/** @type {{n:number}} */ (db.prepare('SELECT count(*) n FROM requests WHERE grant_id=?').get(spec.id)).n>=spec.maxRequests)throw Error('authorization_attempt_limit');
      const scopes=[['REQUEST',spec.id+':'+binding.sampleId,'request'],['TASK',intent.binding.taskId,'task'],['BATCH',spec.batchId,'batch'],['DAY',dayKey(now()),'day'],['GLOBAL','all','global']];
      const accountRows=scopes.map(([scope,key,policy])=>{
        const id=encode([spec.principalId,spec.currency,scope,key]),budget=spec.budgets[policy];
        let row=/** @type {Account | undefined} */ (db.prepare('SELECT * FROM accounts WHERE id=?').get(id));
        if(row && (row.limit_nano!==budget.limitNano || row.max_requests!==budget.maxRequests))throw Error('budget_policy_conflict');
        if(!row){db.prepare('INSERT INTO accounts(id,scope,currency,limit_nano,max_requests) VALUES(?,?,?,?,?)').run(id,scope,spec.currency,budget.limitNano,budget.maxRequests);row=/** @type {Account} */ (db.prepare('SELECT * FROM accounts WHERE id=?').get(id));}
        if(money(row.held_nano)+money(row.spent_nano)+amount>money(row.limit_nano))throw Error('budget_exhausted');
        if(row.attempts>=row.max_requests)throw Error('budget_attempt_limit');return row;
      });
      const id=randomUUID(),at=now(),body={inspection,quote,binding,trigger:intent.trigger,reservationDay:dayKey(now()),priceVersion:quote.versions.price.id,billingRuleVersion:quote.versions.rule.id,mode:spec.mode,usage:null,actualNano:null,failureReason:null};
      db.prepare("INSERT INTO requests VALUES(?,?,?,?,?,?,?,?,?,'CREATED','UNRESERVED',NULL,?,?,?)").run(id,spec.id,spec.batchId,intent.intentId,expected.taskId,spec.principalId,spec.capability,binding.sampleId,binding.inputHash,encode(body),at,at);
      audit(id,'CREATED');update({id},'AUTHORIZED','UNRESERVED',body);audit(id,'AUTHORIZED');
      for(const row of accountRows){db.prepare('UPDATE accounts SET held_nano=?,attempts=attempts+1 WHERE id=?').run((money(row.held_nano)+amount).toString(),row.id);db.prepare('INSERT INTO reservations VALUES(?,?,?)').run(id,row.id,amount.toString());}
      update({id},'RESERVED','HELD',body);audit(id,'RESERVED',{reserveNano:amount.toString()}); return id;
    }); },
    startOwner() { return transaction(()=>{const id=randomUUID();db.prepare("INSERT INTO owners(id,status,process_id) VALUES(?,'ACTIVE',?)").run(id,process.pid);return id;}); },
    /** @param {string} id @param {string} owner */
    dispatch(id,owner) { return transaction(()=>{
      const row=requestRow(id);if(row.state!=='RESERVED' || /** @type {{status:string} | undefined} */ (db.prepare("SELECT status FROM owners WHERE id=?").get(owner))?.status!=='ACTIVE')throw Error('dispatch_denied');
      const spec=grantRow(row.grant_id);if(!validExecutionAuthorization(spec,rootPolicy))throw Error('live_disabled');
      if(/** @type {Charge} */ (decode(row.body)).reservationDay!==dayKey(now()))throw Error('reservation_day_changed');
      if(/** @type {{n:number}} */ (db.prepare("SELECT count(*) n FROM requests WHERE principal_id=? AND billing_state='UNKNOWN'").get(spec.principalId)).n)throw Error('principal_cost_unknown');
      db.prepare('UPDATE requests SET owner=? WHERE id=?').run(owner,id);update(row,'DISPATCHING','HELD',/** @type {Charge} */ (decode(row.body)));audit(id,'DISPATCHING');
      return Object.freeze({requestId:id,executionKind:spec.executionKind,liveApproved:spec.liveApproved});
    }); },
    /** @param {string} id */
    cancelUnsent(id) { return transaction(()=>{
      const row=requestRow(id);if(row.state!=='RESERVED')throw Error('cannot_cancel_sent');
      for(const r of reservations(id))db.prepare('UPDATE accounts SET held_nano=? WHERE id=?').run((money(r.held_nano)-money(r.amount_nano)).toString(),r.account_id);
      update(row,'CANCELLED_UNSENT','RELEASED',/** @type {Charge} */ (decode(row.body)));audit(id,'CANCELLED_UNSENT');
      // Attempts and unique sample claims deliberately survive cancellation.
    }); },
    /** @param {string} id @param {{taskId:string, inspection:import("./billing-contract.ts").Inspection}} request */
    claimTransport(id,{taskId,inspection}) {return transaction(()=>{
      const row=requestRow(id),spec=grantRow(row.grant_id),body=/** @type {Charge} */ (decode(row.body));
      if(row.state!=='DISPATCHING' || row.billing_state!=='HELD' || row.task_id!==taskId ||
          /** @type {{status:string} | undefined} */ (db.prepare('SELECT status FROM owners WHERE id=?').get(row.owner))?.status!=='ACTIVE' ||
          !validExecutionAuthorization(spec,rootPolicy) || spec.capability!=='LIGHTWEIGHT' ||
          spec.trigger!=='USER' || spec.maxRequests>4 || spec.concurrency!==1 ||
          !spec.bindings.every(b=>['R1','R2','R3','R4'].includes(b.sampleId)) ||
          encode(body.inspection)!==encode(inspection) || body.reservationDay!==dayKey(now()) ||
          /** @type {{n:number}} */ (db.prepare("SELECT count(*) n FROM requests WHERE principal_id=? AND billing_state='UNKNOWN'").get(row.principal_id)).n ||
          db.prepare("SELECT 1 FROM audit WHERE request_id=? AND event='TRANSPORT_ATTEMPT'").get(id))throw Error('transport_claim_denied');
      const holds=reservations(id);
      if(holds.length!==5 || holds.some(r=>money(r.held_nano)<money(r.amount_nano)))throw Error('transport_reservation_missing');
      audit(id,'TRANSPORT_ATTEMPT');
      return Object.freeze({executionKind:spec.executionKind,liveApproved:spec.liveApproved});
    });},
    /** @param {string} id @param {string} reason */
    unknown(id,reason) { return transaction(()=>{const row=requestRow(id);if(row.state!=='DISPATCHING')throw Error('unknown_transition_denied');heldUnknown(row,reason);}); },
    /** @param {string} id @param {Receipt} receipt @param {{success?:boolean,failureReason?:string|null}} [options] */
    settle(id,receipt,{success=true,failureReason=null}={}) { return transaction(()=>{
      const row=requestRow(id);if(!['DISPATCHING','UNKNOWN'].includes(row.state) || !['HELD','UNKNOWN'].includes(row.billing_state))throw Error('already_settled_or_unsent');
      if(receipt?.status==='UNKNOWN'){if(row.state==='DISPATCHING')heldUnknown(row,receipt.reason);return 'UNKNOWN';}
      if(!['RECONCILED','OVER_RESERVATION'].includes(receipt?.status))throw Error('invalid_receipt');
      const body=/** @type {Charge} */ (decode(row.body));if(receipt.currency!==body.quote.currency || !receipt.usage)throw Error('invalid_receipt');
      const actual=money(receipt.actualNano),over=receipt.stopFurtherRequests===true || receipt.status==='OVER_RESERVATION';
      for(const r of reservations(id))db.prepare('UPDATE accounts SET held_nano=?,spent_nano=? WHERE id=?').run((money(r.held_nano)-money(r.amount_nano)).toString(),(money(r.spent_nano)+actual).toString(),r.account_id);
      const late=row.state==='UNKNOWN';update(row,success&&!over&&!late?'SUCCEEDED':'FAILED','SETTLED',{...body,usage:receipt.usage,actualNano:actual.toString(),receipt,failureReason:late?'late_usage_reconciled_no_result_commit':success&&!over?null:safeReason(failureReason??'request_failed')});
      if(over)db.prepare("UPDATE grants SET status='PAUSED' WHERE id=?").run(row.grant_id);
      audit(id,late?'LATE_USAGE_RECONCILED':'SETTLED',{actualNano:actual.toString(),over});return over?'STOP':late?'LATE_SETTLED':'SETTLED';
    }); },
    /** @param {string} owner */
    interruptOwner(owner) { return transaction(()=>{
      if(!db.prepare("UPDATE owners SET status='INTERRUPTED' WHERE id=? AND status='ACTIVE'").run(owner).changes)throw Error('owner_not_active');
      const rows=/** @type {LedgerRow[]} */ (db.prepare("SELECT * FROM requests WHERE owner=? AND state='DISPATCHING'").all(owner));
      for(const row of rows)heldUnknown(row,'owner_interrupted');return rows.length;
    }); },
    /** @param {string} owner */
    stopOwner(owner) {return transaction(()=>{if(/** @type {{n:number}} */ (db.prepare("SELECT count(*) n FROM requests WHERE owner=? AND state='DISPATCHING'").get(owner)).n)throw Error('owner_has_active_requests');db.prepare("UPDATE owners SET status='STOPPED' WHERE id=? AND status='ACTIVE'").run(owner);});},
    /** @param {string} id */
    read(id) {check();const row=requestRow(id);return {...row,body:/** @type {Charge} */ (decode(row.body))};},
    accounts() {check();return /** @type {Account[]} */ (db.prepare('SELECT * FROM accounts ORDER BY id').all());},
    /** @param {string} id */
    audit(id) {check();return /** @type {AuditRow[]} */ (db.prepare('SELECT * FROM audit WHERE request_id=? ORDER BY seq').all(id)).map(r=>({...r,metadata:/** @type {unknown} */ (decode(r.metadata))}));},
    pendingRecovery() {check();return /** @type {Pick<LedgerRow,"id"|"owner"|"state">[]} */ (db.prepare("SELECT id,owner,state FROM requests WHERE state IN ('RESERVED','DISPATCHING','UNKNOWN')").all());},
    /** @param {(pid: number) => boolean} isDead */
    recoverDeadOwners(isDead) {return transaction(()=>{
      if(typeof isDead!=='function')throw Error('owner_verifier_required');let count=0;
      for(const owner of /** @type {{id:string,process_id:number|null}[]} */ (db.prepare("SELECT * FROM owners WHERE status='ACTIVE'").all())) {
        if(!owner.process_id || isDead(owner.process_id)!==true)continue;
        db.prepare("UPDATE owners SET status='INTERRUPTED' WHERE id=?").run(owner.id);
        for(const row of /** @type {LedgerRow[]} */ (db.prepare("SELECT * FROM requests WHERE owner=? AND state='DISPATCHING'").all(owner.id))){heldUnknown(row,'process_terminated');count++;}
      }return count;
    });},
    close() {if(!closed){db.close();closed=true;}},
  });
}
