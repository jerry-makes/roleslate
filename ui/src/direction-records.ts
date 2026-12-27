export interface Fact {id: string; experience_title?: string; raw_text: string}
export interface Direction {
  id: string;
  name: string;
  overview: string;
  context?: string;
  stale?: boolean;
  source_direction_id?: string;
  factChanges?: import('../../app/role-contract').FactChanges;
  skill_ids?: string[];
  notes?: string;
  dependencies?: {evidence?: Fact[]; skills?: {id: string; name: string}[]};
  supporting_evidence_ids?: string[];
  typical_work?: string[];
  why_explore?: {basis: string; text: string}[];
  explicit_gaps?: {description?: string; source_quote?: string; evidence_id?: string}[];
  unknown_or_to_validate?: string[];
  next_steps?: string[];
}

export interface Entry {direction: Direction; saved?: Direction; retained?: Direction}

export interface Notebook {
  latest?: {directions?: Direction[]} | null;
  saved: Direction[];
  unbookmarked?: Retained[];
  excludedFromAll?: string[];
}
type Retained = Direction & {displayed_result_id: string};

export function savedFor(state: Notebook, direction: Direction) {
  return state.saved.find(row=>row.id===direction.id||row.source_direction_id===direction.id)
    ?? state.saved.find(row=>row.name.trim().toLowerCase()===direction.name.trim().toLowerCase());
}

export function retainedFor(state: Notebook, id: string) {
  return state.unbookmarked?.find(row=>row.id===id||row.displayed_result_id===id);
}

export function records(state: Notebook) {
  const rows=new Map<string,Entry>();
  for(const direction of state.latest?.directions??[]){
    rows.set(direction.id,{direction,saved:savedFor(state,direction),retained:retainedFor(state,direction.id)});
  }
  // A bookmark can be attached to this exploration by id or by name. Don't
  // append it a second time. Exclusion applies only to the appended records.
  const excluded=new Set(state.excludedFromAll??[]);
  const represented=new Set([...rows.values()].map(row=>row.saved?.id));
  for(const saved of state.saved){
    if(!excluded.has(saved.id)&&!represented.has(saved.id))rows.set(saved.id,{direction:saved,saved});
  }
  for(const retained of state.unbookmarked??[]){
    if(!excluded.has(retained.id)&&!rows.has(retained.id)&&!rows.has(retained.displayed_result_id)){
      rows.set(retained.id,{direction:retained,retained});
    }
  }
  return [...rows.values()];
}

export function directionSummary(d: Direction) {
  if(d.factChanges)return d.factChanges.corrected[0]?.current.text??'有经历待核实';
  if(d.stale)return '资料已更新';
  const fact=d.dependencies?.evidence?.find(row=>d.supporting_evidence_ids?.includes(row.id));
  return fact?.raw_text??d.dependencies?.skills?.find(row=>d.skill_ids?.includes(row.id))?.name??'查看方向依据';
}

export function notebookView(state: Notebook, savedOnly: boolean, term: string, selectedId: string|null) {
  const all=records(state);
  const scope=savedOnly?state.saved.map(saved=>({direction:saved,saved})):all;
  const rows=scope.filter(({direction})=>[direction.name,direction.factChanges?directionSummary(direction):direction.overview]
    .join(' ').toLowerCase().includes(term.toLowerCase()));
  return {all,rows,selectedId:rows.some(row=>row.direction.id===selectedId)?selectedId:rows[0]?.direction.id??null};
}

export function removal(state: Notebook, record: Entry, savedOnly: boolean) {
  const {direction}=record;
  const alsoInAll=savedOnly&&records(state).some(row=>
    row.direction.id===direction.id||row.direction.id===direction.source_direction_id);
  const message=savedOnly
    ? (alsoInAll?'将从已保存记录和全部记录中同时删除。':'仅删除已保存记录中的这份方向。')
    : (record.saved?'仅从全部记录中删除，已保存的方向会保留。':'仅从全部记录中删除。');
  return {message,scope:savedOnly?'saved':'all'};
}

export interface DirectionDraft {direction: string; context: string; focus: string}
export interface NotebookElements {
  'roles-search': HTMLInputElement;
  'roles-requested': HTMLInputElement;
  'roles-code': HTMLInputElement;
  'roles-job-jd': HTMLTextAreaElement;
  'roles-context': HTMLTextAreaElement;
  'roles-beta-form': HTMLFormElement;
  'roles-form': HTMLFormElement;
  'roles-job-form': HTMLFormElement;
}
export type ElementFor<K extends string> = K extends keyof NotebookElements ? NotebookElements[K] : HTMLElement;
type ExploreInput = Pick<import('../../app/role-contract').RoleInput,'requested_direction'|'context'>;
type ExploreResult = {roles?: Notebook};
type Task = import('../../app/task-contract').TaskView<ExploreResult> & {input:Partial<ExploreInput>};
export interface NotebookRequests {
  (path:'/api/profile/roles'):Promise<{roles:Notebook}>;
  (path:'/api/profile/roles/edit',data:{operation:'save'|'replace_saved'|'delete'|'remove_direction';data:import('../../app/role-contract').RoleEdit}):Promise<{roles:Notebook}>;
  (path:'/api/profile/workspaces',data:{jdText:string;title:string;role_direction_id:string}):Promise<{workspace:{id:string}}>;
  (path:'/api/profile/tasks',data:{action:'/api/profile/roles/explore';input:ExploreInput}):Promise<{task:Task}>;
  (path:'/api/profile/tasks?scope=exploration'):Promise<{task:Task|null}>;
  (path:'/api/profile'):Promise<{profile?:{experiences?:unknown[]}}>;
  (path:string):Promise<import('../../app/task-contract').TaskResponse<ExploreResult>>;
}
