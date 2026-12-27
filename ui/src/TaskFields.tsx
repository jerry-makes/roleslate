import type {RefCallback} from 'react';

type FieldProps = {
  label:string;
  value?:string|number;
  field:RefCallback<HTMLInputElement>;
  type?:'text'|'checkbox'|'number'|'time';
  name?:string;
  required?:boolean;
  placeholder?:string;
  maxLength?:number;
  readOnly?:boolean;
  min?:number;
  max?:number;
  checked?:boolean;
  controls?:string;
  className?:string;
};

// Preserve the native form's initial value, dirty flag and reset behavior.
// The workbench enhances selects and validates these nodes directly.
export function Input({label,name,field,type='text',value='',checked,controls,className,...rest}:FieldProps){
  return <label className={className}>{label}<input aria-label={name??label} type={type} {...rest}
    aria-controls={controls} step={type==='number'?'1':undefined} ref={node=>{
      if(!node)return;
      node.value=String(value);
      if(checked!==undefined)node.checked=checked;
      field(node);
    }}/></label>;
}

export type OptionPair=[string,string];
export function Choice({label,rows,selected,field,search,model}:{
  label:string;
  rows:OptionPair[];
  selected?:string;
  field:RefCallback<HTMLSelectElement>;
  search?:boolean;
  model?:boolean;
}){
  return <label>{label}<select aria-label={label} data-automation-model={model?'':undefined}
    data-searchable={search?'true':undefined} data-search-label={search?'搜索时区':undefined}
    data-search-placeholder={search?'搜索城市或时区':undefined} ref={node=>{
      if(!node)return;
      node.value=selected??rows[0]?.[0];
      field(node);
    }}>{rows.map(([value,text],i)=><option key={i} value={value}>{text}</option>)}</select></label>;
}
