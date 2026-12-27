export interface Poster {
  url: string;
  roles: readonly string[];
  evidence?: string;
  credit?: string;
  license?: string;
}

export interface Origin {url: string; title?: string; publishedAt?: string | null}

export interface Announcement {
  title: string;
  sourceName?: string | null;
  publishedAt?: string | null;
  sourceUrl?: string | null;
  articles?: readonly string[];
  applications?: readonly string[];
  posters?: readonly Poster[];
  origins?: readonly Origin[];
  articleOrigins?: Readonly<Record<string, readonly Origin[]>>;
}

// Persisted discovery snapshots may predate per-source state and full metadata.
export interface StoredNotice {
  id?: string;
  title?: string;
  sourceUrl?: string | null;
  publishedAt?: string | null;
  origins?: Origin[];
  articles?: string[];
  applications?: string[];
  posterChecks?: Poster[];
  extractedRoles?: number;
}

export interface NoticeSource {
  source?: {id?: string; name?: string};
  announcements?: StoredNotice[];
}

export interface NoticeSnapshot {
  lastResult?: (NoticeSource & {sources?: NoticeSource[]}) | null;
  sourceStates?: Record<string, NoticeSource>;
  sharedArticles?: StoredNotice[];
  aiRecruitmentNotices?: StoredNotice[];
}

export interface AnnouncementItem extends Announcement {
  id: string;
  sourceName: string | null;
  sourceUrl: string | null;
  publishedAt: string | null;
}

export interface AnnouncementRecord extends AnnouncementItem {
  labels: Map<string, string>;
  posterSources?: Map<string, Poster[]>;
  articleOrigins?: Record<string, Origin[]>;
}

export interface AnnouncementPage {
  items: AnnouncementItem[];
  page: number;
  pageSize: number;
  total: number;
  announcementCount: number;
  sources: {id: string; name: string}[];
}
