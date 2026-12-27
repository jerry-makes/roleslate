import type {CareerState} from './career-contract';
import type {Message} from './workbench-contract';

type Job = CareerState['jobOpportunities'][number] & {
  location: string;
  discoveredAt: string;
  employmentType: string;
};

type LocalMessage = Pick<Message, 'id' | 'subject' | 'status' | 'ignored' | 'relevant' | 'type'> &
  {syncedAt?: string};

export interface MailState {
  assistantData?: {messages: LocalMessage[]};
}

export type OverviewState = MailState & Omit<CareerState, 'jobOpportunities'> & {
  jobOpportunities: Job[];
};

export interface SummaryRange {
  aiModelId?: string;
  resultPage?: number;
  lastCheckedAt?: string;
}

export interface JobFilters {
  lookbackDays: number;
  directions: string[];
  cities: string[];
  recruitmentType: string;
  salaryDisclosure?: 'disclosed' | 'undisclosed';
}

export interface ReminderWindow {
  reminderDays?: number;
  staleDays?: number;
}

export interface MailLink {
  id: string;
  subject: string;
  type: string;
  href: string;
}

export interface ScheduleLink {
  id: string;
  title: string;
  dueAt: string;
  jobTitle: string;
  overdue: boolean;
  href: string;
}

export interface ApplicationLink {
  applicationId: string;
  title?: string;
  company?: string;
  updatedAt: string;
  href: string;
}
