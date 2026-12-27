export interface SearchFilters {
  mode?: 'all'|'any';
  deadlineDays?: number;
  province?: string;
  city?: string;
}

export interface SearchEvidence {
  searchDays?: string;
  searchFiltersEnabled?: boolean;
  searchDaysEnabled?: boolean;
  searchDeadlineEnabled?: boolean;
  searchRegionEnabled?: boolean;
  searchFilters?: SearchFilters;
}

export type GearUpdate = SearchEvidence & {
  sourceSearchTokenBudget?: string;
  searchLimit?: string;
  resumeMatchLimit?: string;
  reassess?: boolean;
};

export type GearPatch = GearUpdate | {sourcePin:{id:string; pinned:boolean}};
export type SavedGear = GearUpdate & {sourcePins?:Record<string,boolean>};
