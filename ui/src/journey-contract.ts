/// <reference lib="es2023.array" />

// Shared by the Node application logic, read-only projections and UI.
// A stage ID identifies a round. Its type alone is not unique.
export interface Round {
  id: string;
  type: string;
}

export interface JourneyEvent {
  id?: string;
  type: string;
  title?: string;
  note?: string | null;
  occurred_at?: string;
  created_at?: string;
  metadata: {
    stage?: string;
    stage_id?: string;
    stage_type?: string;
    stage_label?: string;
    to_stage_id?: string;
    to_stage_label?: string;
    skipped_stage_ids?: string[];
    status_event_id?: string;
    cancelled_event_id?: string;
    from?: string;
    to?: string;
    result?: string;
    outcome?: string;
  };
}

export interface Application {
  started_at?: string | null;
  applied_at?: string | null;
  closed_at?: string | null;
  stage_plan?: Round[];
  archived_stages?: Round[];
  status?: string;
  current_stage_id?: string | null;
  closed_reason?: string|null;
  events?: JourneyEvent[];
}

export type StageState = 'current' | 'visited' | 'failed' | 'passed' | 'declined' |
  'unrecorded' | 'skipped' | 'not_entered';
export interface FlowStage extends Round {
  label: string;
  key: string;
  current: boolean;
  notEnteredFrom?: string;
  result: string;
  state: StageState;
}
export type TimelineEntry<T extends JourneyEvent> = {event: T; transition?: T};

// The editor submits only changed fields. The service uses the same version
// to reject a stale write and to distinguish an explicitly chosen schedule.
export interface StageTimeChange {
  stageId: string;
  value: string | null;
  todoId: string | null;
  expectedVersion: string;
  expectedTodoRevision?: number;
}
