interface StoredDraft<Document> {
  revision:number;
  draft?:{revision:number;document:Document}|null;
}

interface DraftPorts<Document> {
  document():Document|null;
  current():StoredDraft<Document>|undefined;
  expectedRevision():number;
  draftRevision():number;
  updateRevision(revision:number):void;
  generation():number;
  cancelTimer():void;
  signature(value:Document|null):string;
  writingVersion():boolean;
  guided():boolean;
  dirty():boolean;
  sharedDirty():boolean;
  readOnly():boolean;
  remember():void;
  discard():Promise<unknown>;
  write(value:Document|null, revision:number):Promise<{draft:{revision:number}}>;
  alreadyStored():void;
  recovered():void;
  failure(error:unknown):void;
}

// Each queued save reads the current editor, not a stale snapshot taken when
// typing scheduled the timer. Only the payload sent across the API is cloned.
export function createResumeDraft<Document>(ports: DraftPorts<Document>){
  let pending=Promise.resolve(), writing=false, failure:unknown=null;

  function matchesStoredDraft(){
    const item=ports.current();
    return !!item?.draft&&item.revision===ports.expectedRevision()&&
      item.draft.revision===ports.draftRevision()&&
      ports.signature(item.draft.document)===ports.signature(ports.document());
  }

  function fail(error:unknown){
    failure=error;
    ports.failure(error);
  }

  async function synchronize(){
    if(ports.writingVersion())return;
    if(ports.guided()){
      ports.remember();
      return;
    }
    if(!ports.dirty()){
      if(ports.draftRevision()&&!ports.readOnly()){
        try{
          await ports.discard();
          failure=null;
          ports.remember();
        }catch(error){fail(error);}
      }
      return;
    }
    if(ports.sharedDirty()||ports.readOnly())return;
    if(matchesStoredDraft()){
      failure=null;
      ports.alreadyStored();
      return;
    }
    const generation=ports.generation(), value=structuredClone(ports.document());
    writing=true;
    try{
      const saved=await ports.write(value,ports.draftRevision());
      failure=null;
      ports.updateRevision(saved.draft.revision);
      if(generation===ports.generation())ports.remember();
      if(generation===ports.generation())ports.recovered();
    }catch(error){fail(error);}
    finally{writing=false;}
  }

  function persistDraft(){
    if(ports.document())pending=pending.then(synchronize);
    return pending;
  }

  // A new edit during a request must settle before the explicit save reads
  // the draft revision. An unchanged draft must not create a second revision.
  async function settleDraft(){
    let generation:number;
    do{
      ports.cancelTimer();
      generation=ports.generation();
      await persistDraft();
    }while(generation!==ports.generation());
    return !failure;
  }

  return {
    matchesStoredDraft,persistDraft,settleDraft,
    get pending(){return pending;},
    get writing(){return writing;},
    get failed(){return !!failure;},
    clearError(){failure=null;}
  };
}
