import {createRef} from 'react';
import {mountView} from './mount-rows';

interface ArchiveData {
  schemaVersion:1;
  experiences:unknown[];
  evidence:unknown[];
  skills:unknown[];
}
interface Result {profile:unknown}
interface Services {
  includeSources:boolean;
  paths:{file:string;download:string};
  maxFile:number;
  maxJson:number;
  revision():number;
  isBundle(file:File):Promise<boolean>;
  sendBundle(file:File,revision:number,validateOnly:boolean):Promise<Result>;
  sendJson(request:{expected_revision:number;profile:ArchiveData;validateOnly?:true}):Promise<Result>;
  confirm():Promise<boolean>;
  accepted(profile:unknown):void;
  errorText(error:unknown):string;
}

async function readJson(file:File,maxBytes:number):Promise<ArchiveData> {
  if(/\.jobprofile$/i.test(file.name))throw Error('invalid_profile_archive');
  if(file.size>maxBytes)throw Error('input_too_large');
  let value;
  try {
    const data=JSON.parse(await file.text());
    value=data?.profile??data;
  } catch {
    throw Error('invalid_profile_archive');
  }
  if(value?.schemaVersion!==1||!Array.isArray(value.experiences)||
    !Array.isArray(value.evidence)||!Array.isArray(value.skills))throw Error('invalid_profile_archive');
  return value;
}

// Both requests refer to the same file and the revision when it was selected.
async function prepare(file:File,ops:Services) {
  const revision=ops.revision();
  if(file.size>ops.maxFile)throw Error('profile_bundle_too_large');
  if(await ops.isBundle(file))return (validate:boolean)=>ops.sendBundle(file,revision,validate);
  const profile=await readJson(file,ops.maxJson);
  return (validate:boolean)=>ops.sendJson({
    expected_revision:revision,profile,...(validate?{validateOnly:true as const}:{})
  });
}

export function profileArchiveTools(ops:Services) {
  const body=document.createElement('div');
  body.className='archive-layout';
  const status=createRef<HTMLParagraphElement>();
  async function select(input:HTMLInputElement) {
    const file=input.files?.[0],message=status.current;
    if(!file||input.disabled||!message)return;
    const owner=body.closest('dialog');
    input.disabled=true;
    message.textContent='';
    try {
      const restore=await prepare(file,ops);
      await restore(true);
      if(!owner?.open||!await ops.confirm()||!owner.open)return;
      const result=await restore(false);
      ops.accepted(result.profile);
    } catch(error) {
      if(owner?.open)message.textContent=ops.errorText(error);
    } finally {
      input.disabled=false;
      input.value='';
    }
  }
  const glyph=(path:string)=><svg className="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d={path}/></svg>;
  const dispose=mountView(body,<>
    <section className="archive-row">
      <div className="archive-copy"><h3>导出备份</h3><p>保存在本机 妥善保管</p></div>
      <button type="button" className="" data-profile-action="export">{glyph(ops.paths.download)}导出档案</button>
    </section>
    <section className="archive-row archive-restore">
      <div className="archive-copy"><h3>恢复档案</h3><p>从此前导出的档案文件恢复</p></div>
      <div className="file-upload">
        <input id="profile-a-restore" type="file" accept=".json,.jobprofile,application/json" hidden
          onChange={event=>void select(event.currentTarget)}/>
        <span className="file-name" data-file-name="profile-a-restore" role="status">未选择文件</span>
        <button type="button" className="" data-profile-action="choose-file" data-input="profile-a-restore">{glyph(ops.paths.file)}选择文件</button>
      </div>
      <p ref={status} className="restore-status form-error" role="alert"/>
    </section>
    {ops.includeSources&&<section className="archive-row">
      <div className="archive-copy"><h3>原始资料</h3></div>
      <div className="row wrap">
        <button type="button" className="" data-profile-action="source">查看原文</button>
        <button type="button" className="" data-profile-action="pending">待核对事项</button>
      </div>
    </section>}
    <section className="archive-row archive-danger">
      <div className="archive-copy"><h3>删除档案</h3><p>清空经历，保留岗位和投递记录。</p></div>
      <button type="button" className="danger" data-profile-action="delete-all">删除档案</button>
    </section>
  </>);
  return {body,dispose};
}
