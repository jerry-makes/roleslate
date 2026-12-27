/** Local, timezone-independent field values. Native min/max stay on the input. */
export type View = 'year' | 'month' | 'day';
export type Kind = 'date' | 'month' | 'datetime-local';
export type Anchor = HTMLElement & {disabled?: boolean; readOnly?: boolean};
export type Field = HTMLInputElement & {calendarCanClear?: () => boolean};

export interface CalendarOptions {
  kind: Kind;
  label: string;
  value?: string;
  min?: string;
  max?: string;
  canClear?: boolean;
  clearLabel?: string;
  ongoing?: boolean;
  valid?(value: string): boolean;
  onCommit(value: string): void;
}

export interface ActivePicker {
  anchor: Anchor;
  panel: HTMLElement;
  close(focus: boolean): void;
}
export interface MinuteOptions {
  label: string;
  value?: string | null;
  onChange(instant: string | null): void;
}
