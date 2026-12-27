import type {BodyStatus} from '../../app/mail-suggestions.mjs';

export interface Message extends BodyStatus {
  id: string;
  subject: string;
  status?: string;
  applicationId?: string;
  needsReview?: boolean;
  readAt?: string | null;
  ignored?: boolean;
  eventLabel?: string;
  relevant?: boolean;
  type: string;
  event?: {kind: string} | null;
  sender?: string;
  timeElapsed?: boolean;
  receivedAt: string;
  bodyPreview?: string;
  origin: string;
  sourceLabel?: string;
  accountId?: string;
}

export type StoredMail = Message & {body:string};

export interface Run {
  id: string;
  title: string;
  startedAt?: string | null;
  status?: string | null;
  taskId?: string;
}
