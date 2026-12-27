import type {StoredTask} from './profile-task-scope.mjs';

export interface TaskBody {
  error?: string;
  analysisId?: string;
  variant?: {id?: string};
  profile?: unknown;
  empty?: boolean;
}
export interface TaskRecord<T = TaskBody> extends StoredTask {
  owner: string;
  job_workspace_id?: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  resource_id: string | null;
  result: T | null;
  governance?: unknown;
  analysisStage?: string | null;
}

export interface TaskExecution {
  signal: AbortSignal;
  reportStage(stage: string): void;
  progress(): void;
}
export interface RunnerPorts {
  store: {
    readTask(key: string): Promise<TaskRecord | null>;
    saveTask(key: string, task: TaskRecord, expected: string | null): Promise<unknown>;
  };
  execute(key: string, task: TaskRecord, context: TaskExecution): Promise<{status: number; body: TaskBody}>;
  invalidate(key: string): void;
  log?(event: {event: string; taskId: string; action: string; status?: string; elapsedMs?: number}): void;
  timeoutMs?: number;
  timeoutForTask?(task: TaskRecord): number;
  jobWorkspaceId?: string | null;
  allowedActions?: ReadonlySet<string>;
  governanceLifecycle?: {
    bindTask(admission: unknown, task: TaskRecord): Promise<unknown>;
    observeInterruptedTask(task: TaskRecord): void;
    interruptTask(id: string): void;
    assertRunnable(task: TaskRecord): void;
    taskFailed(task: TaskRecord): void;
  };
}

export interface LiveRun {
  id: string;
  controller: AbortController;
  stage: string | null;
  changed: AbortController | null;
}
export interface TaskRunner {
  hasActiveWork(key?: string): boolean;
  read(key: string): Promise<TaskRecord | null>;
  waitForAnalysis(key: string, id: string, disconnect: AbortSignal, seenStage?: string | null): Promise<TaskRecord | null>;
  stop(key: string, id: string): Promise<TaskRecord | null>;
  start(key: string, action: string, input: object, authorize?: () => boolean, admission?: unknown): Promise<TaskRecord>;
}

// Progress readers only consume this subset of a task.
export type TaskView<T> = Pick<TaskRecord<T>, 'task_id' | 'task_type' | 'status' | 'error' | 'result' | 'analysisStage'>;
export type TaskResponse<T> = {task: TaskView<T>};
