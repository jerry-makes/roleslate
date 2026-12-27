import {mountView} from './mount-rows';

import type {CertificateFields as Certificate, SkillFields as Skill} from '../../app/profile-support.mjs';

export function certificateForm(values:Partial<Certificate>={}) {
  const form=document.createElement('form');
  form.className='book-certificate-form';
  const dispose=mountView(form,<div className="form-grid">
    <label className="full">证书或荣誉名称<input type="text" name="name" required maxLength={500} defaultValue={values.name??''}/></label>
    <label>颁发机构<input type="text" name="issuer" maxLength={500} defaultValue={values.issuer??''}/></label>
    <label>取得日期<input type="date" name="date" maxLength={500} defaultValue={values.date??''}/></label>
    <label className="full">说明<textarea name="description" maxLength={500} defaultValue={values.description??''}/></label>
  </div>);
  function read(): Certificate {
    const fields=new FormData(form);
    const value=(key:keyof Certificate)=>String(fields.get(key)??'').trim();
    return {name:value('name'),issuer:value('issuer'),date:value('date'),description:value('description')};
  }
  return {form,dispose,read};
}

export function skillRecord({id,name,declaration}:Skill) {
  return {id,name,declaration:declaration??''};
}

export function skillForm(old?:Skill) {
  const form=document.createElement('form');
  form.className='book-single-skill';
  // Preserve the original textarea parser's treatment of a leading line break.
  const declaration=(old?.declaration??'').replace(/^\r?\n|^\r/,'');
  const dispose=mountView(form,<>
    <label>技能名称<input name="name" aria-label="技能名称" required placeholder="例如 Python" defaultValue={old?.name??''}/></label>
    <label>技能声明<textarea name="declaration" aria-label="技能声明" rows={4} placeholder="例如 使用 Python 清理问卷数据" defaultValue={declaration}/></label>
  </>);
  function read(current:Skill[]) {
    const fields=new FormData(form);
    const item={name:String(fields.get('name')??'').trim(),declaration:String(fields.get('declaration')??'').trim()};
    const items=current.map(skillRecord);
    if (!old) return [...items,item];
    const index=items.findIndex(s=>s.id===old.id);
    if (index<0) throw Error('资料已变化 请重新打开后编辑');
    items[index]={id:old.id,...item};
    return items;
  }
  return {form,dispose,read};
}
