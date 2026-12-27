type TextValues<Key extends string> = Partial<Record<Key, string>>;
export type Basics = TextValues<
  'name' | 'phone' | 'email' | 'contact' | 'location' | 'expectedCity' | 'employmentType' |
  'availability' | 'website' | 'github' | 'wechat' | 'linkedin' | 'portfolio' | 'gender' |
  'birthDate' | 'birthMonth' | 'birthYear' | 'hometown' | 'languages' | 'height' | 'weight' |
  'ethnicity' | 'politicalStatus' | 'maritalStatus'
>;
export type Education = TextValues<'id' | 'institution' | 'major' | 'degree' | 'title' | 'start' | 'end' |
  'expectedGraduation' | 'location' | 'courses'>;
export type Details = TextValues<'role' | 'institution' | 'start' | 'end' | 'location'>;
export type Entry = {id: string; title: string; body: string; details: Details};
export type Experience = {title: string; resumeDetails?: Details};
export type Asset = TextValues<'name' | 'description' | 'issuer' | 'date'>;

// The editor, history preview and exported pages all read old and current variants.
// A paper row may contain a reference, a locally authored entry or a legacy skill.
export type PaperDetail = Details & Education;
export type PaperBasics = Basics & {education?:Education[]; photo?:string; targetRole?:string};
export type PaperEntry = Asset & Partial<Omit<Entry,'details'>> & {
  section?:string;
  experienceId?:string;
  kind?:string;
  details?:PaperDetail;
  resumeDetails?:PaperDetail;
  bullets?:{id?:string; text?:string}[];
};

export interface PaperOptions {
  layout?:string;
  font?:string;
  density?:string;
  pageMargin?:string;
  dateFormat?:string;
  color?:string;
  template?:string;
  entryOrder?:Record<string,string[]>;
  sectionOrder?:string[];
  moduleOrder?:string[];
  hiddenSections?:string[];
  hiddenExperienceIds?:string[];
  hiddenSkillIds?:string[];
  sectionTitles?:Record<string,string>;
  deletedSections?:string[];
}

export interface PaperDocument {
  editorVersion?:number;
  presentation?:PaperOptions;
  targetRole?:string;
  summary?:string;
  basics?:PaperBasics;
  manualEntries?:PaperEntry[];
  experiences?:PaperEntry[];
  skills?:PaperEntry[];
  certificates?:PaperEntry[];
}

export type PaperColumn = 'main'|'side';
export type SkillCell = {name?:string; body?:string};
export type ContactPair = [string,string|null|undefined];
