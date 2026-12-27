import type {FieldGroup, PersonalValues} from '../../app/public/profile-fields.mjs';
import {mountView} from './mount-rows';

type Values = Readonly<Record<string, string | undefined>>;
interface EditorProps {
  groups: readonly FieldGroup[];
  values: PersonalValues;
  locationLabel: string;
  paths: {user: string; file: string};
  chevron: () => SVGSVGElement;
}

const inputType: Values = {
  phone:'tel', email:'email', birthDate:'date', birthMonth:'month',
  website:'url', linkedin:'url', height:'number', weight:'number',
};
const hints: Values = {
  phone:'请输入常用联系电话',email:'例如 name@example.com',
  targetRole:'例如 产品经理',location:'例如 浙江 温州',expectedCity:'例如 上海 杭州',
  website:'https://example.com',linkedin:'https://www.linkedin.com/in/用户名',
  height:'例如 170',weight:'例如 60',ethnicity:'例如 汉族',hometown:'例如 浙江 温州',
  politicalStatus:'例如 群众',maritalStatus:'例如 未婚',birthYear:'例如 2000',
};
const unlimited = new Set(['targetRole','expectedCity','website','linkedin']);

function Field({name,label,value=''}:{name:string;label:string;value?:string}) {
  if (name==='location') return <div className="personal-region">
    <label htmlFor="personal-location">{label}</label>
    <input id="personal-location" name={name} maxLength={500} autoComplete="off"
      defaultValue={value} placeholder={hints[name]} />
  </div>;
  if (name==='gender') {
    const options=['','男','女','不便透露'];
    if (value&&!options.includes(value)) options.push(value);
    return <label className="">{label}<select name={name} aria-label={label} defaultValue={value}>
      {options.map(key=><option key={key} value={key}>{key||'请选择性别'}</option>)}
    </select></label>;
  }
  return <label className="">{label}<input name={name} aria-label={label} type={inputType[name]??'text'}
    maxLength={unlimited.has(name)?undefined:500} defaultValue={value??''} placeholder={hints[name]} /></label>;
}

function Glyph({path}:{path:string}) {
  return <svg className="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>;
}

function Avatar({photo,paths}:{photo?:string;paths:EditorProps['paths']}) {
  return <section className="personal-avatar-area" aria-label="头像">
    <div className="personal-avatar-preview">
      <img className="personal-photo" alt="个人头像" src={photo||undefined} hidden={!photo}/>
      <span className="avatar-empty" hidden={!!photo}><Glyph path={paths.user}/></span>
    </div>
    <div className="personal-avatar-actions">
      <h3>头像</h3>
      <input id="profile-a-photo" type="file" accept="image/jpeg,image/png" hidden/>
      <div className="avatar-action-buttons">
        <button type="button" className="avatar-action" data-profile-action="choose-file"
          data-input="profile-a-photo" aria-describedby="profile-photo-requirements">
          <span className="avatar-upload-label">{photo?'更换头像':'上传头像'}</span>
        </button>
        <button type="button" className="avatar-action danger" data-profile-action="remove-photo">移除头像</button>
      </div>
      <p id="profile-photo-requirements" className="muted">JPEG 或 PNG，最大 200 KB</p>
    </div>
  </section>;
}

// Keep the inputs uncontrolled. The dialog owns validity, draft comparison,
// calendar bindings and save completion, including edits made during a save.
function PersonalFields({groups,values,locationLabel,paths,chevron}:EditorProps) {
  return groups.map(({title,fields},index)=>{
    const controls=fields.map(([key,label])=>
      <Field key={key} name={key} label={label} value={key==='location'?locationLabel:values[key]}/>);
    if (index===0) return <section key={title} className="personal-info-section personal-identity">
      <h3>{title}</h3>
      <div className="personal-identity-body">
        <Avatar photo={values.photo} paths={paths}/>
        <div className="form-grid personal-contact">{controls}</div>
      </div>
    </section>;
    const grid=<div className="form-grid">{controls}</div>;
    if (title==='其他信息') return <details key={title} className="personal-info-section personal-optional-fields">
      <summary ref={node=>{if(node&&!node.firstElementChild)node.append(chevron())}}>其他信息（选填）</summary>
      {grid}
    </details>;
    return <section key={title} className="personal-info-section" aria-label={title}>
      <h3>{title}</h3>{grid}
    </section>;
  });
}

export function personalForm(props:EditorProps) {
  const form=document.createElement('form');
  form.className='personal-details-form';
  const dispose=mountView(form,<PersonalFields {...props}/>);
  return {form,dispose};
}
