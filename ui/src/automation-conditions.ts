export interface Conditions {
  query?:string;
  directions?:string[];
  cities?:string[];
  recruitmentType?:string;
  salaryDisclosure?:string;
  mailTypes?:string[];
  syncFirst?:boolean;
  recentDays?:number;
  searchLimit?:number;
  maxNewJobs?:number;
  lookbackDays?:number;
  reminderDays?:number;
  staleDays?:number;
  mailLimit?:number;
}
