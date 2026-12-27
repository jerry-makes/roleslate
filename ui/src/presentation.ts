export interface Presentation {
  fontSize: 'compact';
  accent: string;
  colorMode: 'system' | 'light' | 'dark';
  reduceMotion: boolean;
  pointerMode?: 'theme' | 'system';
  defaultAccent?: boolean;
  sidebarMode?: 'areas' | 'tree';
  treeFolded?: boolean;
}

export type AppearanceEdit = Partial<Pick<Presentation,
  'colorMode' | 'accent' | 'defaultAccent' | 'pointerMode' | 'reduceMotion'>>;

export interface AppearanceHost {
  read(): Partial<Presentation>;
  update(patch: AppearanceEdit): void;
  iconPath(glyph: 'motion' | 'accent' | 'next'): string;
  bindSwitch(toggle: HTMLButtonElement): void;
  reveal(trigger: HTMLButtonElement, detail: HTMLElement, open: boolean): void;
  afterExit(element: HTMLDialogElement, done: () => void): void;
}
