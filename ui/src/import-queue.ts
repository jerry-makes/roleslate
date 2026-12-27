import type {ImportKind,Original} from './ImportFiles';

type FileRead = {file:File;kind:ImportKind;text:string;unreadablePages:number[];ocrPages:number[]};
type Cancel=()=>void;
interface ImportOptions {
  upload:HTMLElement;
  input:HTMLInputElement;
  errors:Record<string,string>;
  current():boolean;
  pending():boolean;
  start(cancel:Cancel):void;
  progress(name:string):void;
  finish():void;
  clear():void;
  read(file:File,signal:AbortSignal):Promise<FileRead>;
  append(row:Original):void;
}

function failed(file:File,error:unknown,errors:ImportOptions['errors']):Original {
  const {message,name}=error as Error;
  const code=errors[message]?message:name==='PasswordException'?'pdf_encrypted':name==='InvalidPDFException'?'pdf_invalid':'file_read_failed';
  const kind=/\.pdf$/i.test(file.name)&&['no_extractable_text','empty_file'].includes(code)?'pdf':null;
  return {file,kind,code};
}

// Dropped and selected files share a single FIFO. Discard outstanding reads
// when the user closes this editor, clears the batch or opens another step.
export function connectImportQueue(options:ImportOptions) {
  const {upload,input}=options;
  const pending:File[]=[];
  let dragDepth=0;
  function dragging(event:DragEvent) {
    return Array.from(event.dataTransfer?.types??[]).includes('Files');
  }
  upload.ondragenter=event=>{
    if(!dragging(event))return;
    event.preventDefault();
    dragDepth++;
    upload.classList.add('drag-over');
  };
  upload.ondragover=event=>{
    if(!dragging(event))return;
    event.preventDefault();
    if(event.dataTransfer)event.dataTransfer.dropEffect='copy';
  };
  upload.ondragleave=event=>{
    if(dragging(event)&&--dragDepth<=0) {
      dragDepth=0;
      upload.classList.remove('drag-over');
    }
  };
  upload.ondrop=event=>{
    if(!dragging(event))return;
    event.preventDefault();
    dragDepth=0;
    upload.classList.remove('drag-over');
    if(event.dataTransfer?.files.length)void readFiles(Array.from(event.dataTransfer.files));
  };
  input.onchange=()=>{
    const files=Array.from(input.files??[]);
    input.value='';
    if(files.length)void readFiles(files);
  };

  async function readFiles(files:File[]) {
    pending.push(...files);
    if(options.pending())return;
    const controller=new AbortController();
    const current=()=>!controller.signal.aborted&&options.current()&&upload.isConnected;
    function cancel() {
      controller.abort();
      pending.length=0;
      if(options.current()&&upload.isConnected)options.finish();
      options.clear();
    }
    try {
      options.start(cancel);
      while(current()&&pending.length) {
        const file=pending.shift()!;
        options.progress(file.name);
        let row:Original;
        try {
          const result=await options.read(file,controller.signal);
          if(!current())return;
          row={...result,body:result.text.replace(/\r\n?/g,'\n')};
        } catch(error) {
          if(!current())return;
          row=failed(file,error,options.errors);
        }
        options.append(row);
      }
    } finally {
      if(current()) {
        options.clear();
        options.finish();
      }
    }
  }
}
