import type {Basics,Education,Details,Entry,Experience,Asset} from './resume-paper-contract';
import type {FieldOrigin} from './resume-guidance';
export type {Entry,Asset} from './resume-paper-contract';
import {ResumePhoto, type ResumePhotoProps} from './ResumePhoto';
import {createAssetCopy} from './ResumeEntries';
import {ResumeModuleHeading, type ModuleHeading, type SyncFold} from './ResumeModuleHeading';
import {createContext, createRef, useContext} from 'react';
import type {ReactNode} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

interface Draft {
  basics?: Basics;
  presentation: {dateFormat?: string};
  targetRole?: string;
  summary?: string;
}
interface Host {
  root: HTMLElement;
  doc: Draft;
  readonly: boolean;
  independent: boolean;
  changed(change?: {editedField?: FieldOrigin}): void;
  monthPicker(input: HTMLInputElement, label: string, disabled: boolean): void;
  formats: readonly [string, string][];
}
const Editor = createContext<Host | null>(null);

function Format() {
  const {doc, root, formats, readonly, changed} = useContext(Editor)!;
  const current = doc.presentation.dateFormat;
  function sync(value: string) {
    if (value === 'original') delete doc.presentation.dateFormat;
    else doc.presentation.dateFormat = value;
    for (const select of root.querySelectorAll<HTMLSelectElement>('.resume-inline-date-format')) {
      select.value = value;
    }
    changed();
  }
  return <select className="resume-inline-date-format" aria-label="日期显示格式"
    defaultValue={current ?? 'original'} disabled={readonly} onChange={event => sync(event.currentTarget.value)}>
    {!formats.some(([id]) => id === current) &&
      <option value={current ?? 'original'} disabled hidden>沿用旧格式</option>}
    {formats.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
  </select>;
}

interface InputProps {
  label: string;
  value?: string;
  edit(value: string): void;
  hint?: string;
  type?: 'date' | 'month';
  area?: boolean;
  origin?: FieldOrigin;
  readOnly?: boolean;
  description?: string;
  wide?: boolean;
}

function Field({label, value, edit, origin, area, type, hint, description, readOnly, wide}: InputProps) {
  const {readonly, monthPicker, changed} = useContext(Editor)!;
  const month = /开始|结束|获得日期/.test(label);
  const placeholder = hint ? hint.replace(/[，；;]?可留空[。；;]?/g, '').trim() : undefined;

  // The existing calendar calls oninput directly. Asset summaries also read
  // the document in a bubbling listener, after this field has committed.
  function bind(input: HTMLInputElement | HTMLTextAreaElement | null) {
    if (!input) return;
    input.value = value ?? '';
    input.oninput = () => {
      edit(input.value);
      changed({editedField:origin});
    };
    if (month && input instanceof HTMLInputElement) monthPicker(input, label, readonly);
    if (readOnly !== undefined) input.readOnly = readOnly;
  }
  const shared = {ref:bind, placeholder, disabled:readonly};
  if (month) return <div className="resume-date-field">
    <div className="resume-date-heading">
      <span>{label}</span>
      {/结束|获得日期/.test(label) && <Format/>}
    </div>
    <label><input {...shared}/></label>
  </div>;
  return <label style={wide ? {gridColumn:'1 / -1'} : undefined}>
    {label}{area ? <textarea {...shared} rows={3} aria-label={description}/>
      : <input {...shared} type={type} data-calendar-kind={label === '预计毕业年月' ? 'month' : undefined}/>}
  </label>;
}

type BasicSpec = [keyof Basics, string, string?, InputProps['type']?];
const contact: BasicSpec[] = [
  ['name','姓名','如：林知行'], ['phone','电话','如：138 0000 0000'],
  ['email','邮箱','如：name@example.com'], ['location','现居城市','如：杭州'],
];
const intent: BasicSpec[] = [
  ['expectedCity','意向城市','例如：杭州 / 上海'], ['employmentType','岗位类型','例如：实习 / 全职'],
  ['availability','到岗时间','例如：两周内'],
];
const social: BasicSpec[] = [
  ['website','个人网站','作品集或个人网站网址'], ['github','GitHub','例如：https://github.com/你的账号'],
  ['wechat','微信','可留空'], ['linkedin','LinkedIn','你的LinkedIn主页'], ['portfolio','其他作品链接','保留的作品集网址'],
];
const personal: BasicSpec[] = [
  ['gender','性别','例如：女'], ['birthDate','生日',undefined,'date'], ['birthMonth','出生年月','如：2003-06','month'],
  ['hometown','籍贯','如：浙江杭州'], ['languages','语言','如：英语 CET-6，可进行日常沟通'],
  ['height','身高','如：170 cm'], ['weight','体重','如：60 kg'], ['ethnicity','民族','如：汉族，可留空'],
  ['politicalStatus','政治面貌','如：共青团员，可留空'], ['maritalStatus','婚姻状态','如：未婚，可留空'],
];

function BasicsList({fields}: {fields: BasicSpec[]}) {
  const {doc} = useContext(Editor)!;
  return fields.map(([key,label,hint,type]) => (
    <Field key={key} label={label} type={type} value={doc.basics?.[key]} hint={hint}
      origin={{path:['basics',key]}} edit={value => {
        const basics = doc.basics ??= {};
        basics[key] = value;
        if (key === 'phone' || key === 'email') {
          basics.contact = [basics.phone, basics.email].filter(Boolean).join(' · ');
        }
      }}/>
  ));
}

function EducationList({item}: {item: Education}) {
  const fields: [keyof Education,string,string?][] = [
    ['institution','学校','如：江南信息大学'], ['major','专业','如：信息管理与信息系统'],
    ['degree','学历','如：本科'], ['title','教育经历名称','如：本科教育'],
    ['start','开始年月','如：2022-09'], ['end','结束年月','如：2026-06'],
  ];
  if (item.expectedGraduation) fields.push(['expectedGraduation','预计毕业年月']);
  fields.push(['location','地点'], ['courses','课程 / 教育说明','如：统计学、数据库原理；补充真实课程与学习成果，可留空。']);
  return fields.map(([id,label,hint]) =>
    <Field key={id} label={label} hint={hint} value={item[id]} area={id === 'courses'} wide={id === 'courses'}
      origin={{educationId:item.id,path:[id]}} edit={value => { item[id] = value; }}/>);
}

function AuthoredFields({section, item}: {section: string; item: Entry}) {
  const label = section === 'skills' ? '技能名称' : section === 'certificates'
    ? '证书或荣誉名称' : section === 'summary' ? '标题' : '经历 / 事项名称';
  const details: [keyof Details,string,string?][] = [];
  if (section === 'certificates') details.push(['role','颁发机构','如：全国大学英语考试委员会'],['start','获得日期','如：2025-06']);
  else if (section !== 'skills' && section !== 'summary') {
    details.push(['institution','单位 / 组织','例如：企业或校园组织'], ['role','角色','例如：实习生 / 项目成员'],
      ['start','开始时间','例如：2025-07'], ['end','结束时间','例如：2025-09']);
    if (section === 'work' || section === 'project') details.push(['location','地点']);
  }
  const origin = (...path: string[]) => ({entryId:item.id,path});
  return <>
    <Field label={label} value={item.title} origin={origin('title')} edit={v => { item.title = v; }}
      hint={section === 'project' ? '例如：真实项目名称' : '填写真实内容'}/>
    {details.length > 0 && <div className="resume-fields">
      {details.map(([id,title,hint]) => <Field key={id} label={title} value={item.details[id]} hint={hint}
        edit={v => { item.details[id] = v; }} origin={origin('details',id)}/>)}
    </div>}
    <Field label="内容" area value={item.body} edit={v => { item.body = v; }} origin={origin('body')}
      hint={section === 'skills' || section === 'certificates' ? '' : '描述真实职责、采取的行动与可核实的成果；每行一个要点，选填项可留空。'}/>
  </>;
}

function ReferenceFields({section, item, text, edit}: {
  section: string; item: Experience; text: string; edit(value: string): void;
}) {
  const {independent} = useContext(Editor)!;
  const details: [keyof Details,string,string?][] = [
    ['institution',section === 'project' ? '项目 / 机构' : '公司 / 组织','如：星舟科技'],
    ['role','职位 / 角色','如：产品运营实习生'], ['start','开始年月','如：2025-07'], ['end','结束年月','如：2025-10'],
  ];
  if (section === 'work' || section === 'project') details.push(['location','地点']);
  return <>
    <div className="resume-fields">
      {independent && <Field label="经历名称" value={item.title} edit={v => { item.title = v; }}/>}
      {details.map(([id,title,hint]) => <Field key={id} label={title} value={item.resumeDetails?.[id]}
        hint={hint} readOnly={!independent} edit={v => {
          if (independent) (item.resumeDetails ??= {})[id] = v;
        }}/>)}
    </div>
    <Field label="" value={text} edit={edit} area description={item.title + '，内容'}/>
  </>;
}

function AssetFields({section, item}: {section: string; item: Asset}) {
  return <>
    <Field label={section === 'skills' ? '技能名称' : '证书或荣誉名称'} value={item.name} edit={v => { item.name = v; }}/>
    {section === 'certificates' && <div className="resume-fields">
      <Field label="颁发机构" value={item.issuer} edit={v => { item.issuer = v; }}/>
      <Field label="获得日期" value={item.date} edit={v => { item.date = v; }}/>
    </div>}
    <Field label="内容" value={item.description} edit={v => { item.description = v; }} area/>
  </>;
}

const mounted = new WeakMap<HTMLElement, () => void>();

// One root per editor, with slots inside the native sortable cards. The host
// reorders the cards without interrupting input, calendar or selection state.
export function createResumeFields(host: Host) {
  const {root, doc} = host;
  mounted.get(root)?.();
  const slots: ReactNode[] = [];
  const ready: (() => void)[] = [];
  function add(target: HTMLElement, content: ReactNode) {
    slots.push(createPortal(content, target, String(slots.length)));
  }
  return {
    heading(target: HTMLElement, props: ModuleHeading) {
      const sync = createRef<SyncFold>();
      add(target, <ResumeModuleHeading {...props} sync={sync} readonly={host.readonly}/>);
      return (open: boolean) => sync.current?.(open);
    },
    basics(fields: HTMLElement, target: HTMLElement, web: HTMLElement, extra: HTMLElement, open: () => void) {
      add(fields, <BasicsList fields={contact}/>);
      add(target, <>
        <Field label="期望岗位" value={doc.targetRole} hint="例如：产品运营 / 前端开发"
          origin={{path:['targetRole']}} edit={v => { doc.targetRole = v; }}/>
        <BasicsList fields={intent}/>
      </>);
      add(web, <BasicsList fields={social}/>);
      add(extra, <>
        <BasicsList fields={personal}/>
        {doc.basics?.birthYear && !doc.basics.birthMonth &&
          <Field label="原出生年份（保留年精度）" value={doc.basics.birthYear} hint="如：2003"
            edit={v => { doc.basics!.birthYear = v; }}/>}
      </>);
      ready.push(open);
    },
    photo(panel: HTMLElement, props: Omit<ResumePhotoProps, 'panel' | 'readonly' | 'independent'>) {
      add(panel, <ResumePhoto {...props} panel={panel} readonly={host.readonly} independent={host.independent}/>);
    },
    education(fields: HTMLElement, item: Education) {
      add(fields, <EducationList item={item}/>);
    },
    authored(panel: HTMLElement, section: string, item: Entry, actions: HTMLElement) {
      add(panel, <AuthoredFields section={section} item={item}/>);
      ready.push(() => panel.append(actions));
    },
    reference(panel: HTMLElement, section: string, item: Experience, text: string, edit: (v: string) => void) {
      add(panel, <ReferenceFields section={section} item={item} text={text} edit={edit}/>);
    },
    assetCopy(target: HTMLElement, section: string, item: Entry | Asset, manual: boolean) {
      return createAssetCopy(add, target, section, item, manual);
    },
    asset(panel: HTMLElement, section: string, item: Asset) {
      add(panel, <AssetFields section={section} item={item}/>);
    },
    summary(panel: HTMLElement) {
      add(panel, <Field label="个人优势" area value={doc.summary} hint="结合真实经历，简述你的能力和适合的岗位。"
        origin={{path:['summary']}} edit={v => { doc.summary = v; }}/>);
    },
    deleteGlyph(button:HTMLButtonElement) {
      button.replaceChildren();
      add(button,<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15"/></svg>);
    },
    restoredSections(target:HTMLElement, keys:string[], title:(key:string)=>string, restore:(key:string)=>void) {
      add(target, keys.map((key,index)=><button key={index} type="button" className="secondary"
        disabled={host.readonly} ref={button=>{if(button)button.onclick=()=>restore(key);}}>
        {'恢复'+title(key)}
      </button>));
    },
    mount() {
      const view = createRoot(document.createDocumentFragment());
      flushSync(() => view.render(<Editor.Provider value={host}>{slots}</Editor.Provider>));
      mounted.set(root, () => view.unmount());
      ready.forEach(callback => callback());
    },
  };
}
