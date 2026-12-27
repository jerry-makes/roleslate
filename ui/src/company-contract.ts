// Rows from the two company summary queries share one projection. Timestamps
// are SQLite millisecond values up to the presentation boundary.
export interface CompanyAggregate {
  key: string;
  name: string;
  count: number;
  kinds: string | null;
  updated: number | null;
  deadline: number | null;
  published: number | null;
  n: number;
  recruiting: number;
  discoveredToday: number;
}

export interface SourceIdentity {
  source: string;
  canonical?: string | null;
  sourceUrl?: string | null;
  workspaceId?: string | null;
}
export interface CompanyPreview extends SourceIdentity {
  key: string;
  id: string;
  title: string;
  favorite: number | null;
  provinces: string;
}

export interface Notice {
  source: string;
  canonical: string;
  id: string;
  title: string;
  url: string;
}

interface DiscoveryEntry {
  source?: {id?: string};
  announcements?: {title?: string; sourceUrl?: string; extractedRoles?: number}[];
}
export interface Discovery {
  lastResult?: DiscoveryEntry & {sources?: DiscoveryEntry[]};
  sourceStates?: Record<string, DiscoveryEntry>;
}
export interface StoredRole {
  employmentType?: string;
  source: string;
  canonicalUrl?: string | null;
  id: string;
  title: string;
  location: string;
  education?: string | null;
  experience?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  metadata?: {workspaceId?: string};
}

export type CompanyDestination = {kind: 'original' | 'apply'; url: string};
export interface CompanySummary {
  key: string;
  name: string;
  count: number;
  locations: string[];
  locationCount: number;
  types: string[];
  favoriteJob: {id: string; title: string; favorite: boolean} | null;
  updatedAt: string | null;
  deadline: string | null;
  publishedAt: string | null;
  titles: string[];
  link: CompanyDestination | null;
}
