// Only the count projection crosses the renderer boundary. The backup archive
// and the single-use restore handle remain owned by the existing controller.
export type BackupCounts = Record<
  'experiences' | 'evidence' | 'skills' | 'directions' | 'opportunities' | 'jobs' |
  'variants' | 'applications' | 'libraryItems' | 'libraryVersions' | 'savedResumes' |
  'todos' | 'notes',
  number
>;
