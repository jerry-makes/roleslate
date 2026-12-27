// Controls are moved, not copied. The visible primary action forwards to the
// native form so required fields and the submitter remain authoritative.
export interface DrawerOptions {
  centered?: boolean;
  contextTools?: boolean;
  footerClose?: boolean;
  headerAction?: {label:string;run:NonNullable<HTMLButtonElement['onclick']>};
  canClose?: ()=>boolean;
  beforeClose?: ()=>boolean|Promise<boolean>;
  isDirty?: ()=>boolean|undefined;
  unsavedCopyId?: string|((panel:HTMLElement|null|undefined)=>string|undefined);
  saveOnClose?: boolean;
  onDiscard?: ()=>void;
  restoreVisibility?: boolean;
  restoreFocus?: ()=>HTMLElement|null|undefined;
  preserveScroll?: boolean;
}

export interface DrawerFormHost {
  footer:HTMLElement;
  dialog:HTMLDialogElement;
  primaryObserver?:MutationObserver;
}

export type Field=HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement;
export type Feedback=HTMLElement & {dismiss?:()=>void};
export type SaveResult=CustomEvent<{success:boolean}>;
