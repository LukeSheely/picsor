export type Tool = 'pi' | 'claude' | 'chatgpt';
export type Status = 'working' | 'needs_me' | 'needs_picture' | 'done' | 'unknown';
export type Reported = 'working' | 'needs_me' | 'finished';
export type Label = 'captured' | 'made_by_ai';

export interface Picture {
  id: string;
  label: Label;
  /** taken before the work started, so it never counts as the result */
  before: boolean;
  createdAt: number;
}

export interface Card {
  id: string;
  tool: Tool;
  /** null when titles are hidden for this tool */
  title: string | null;
  folder: string | null;
  status: Status;
  statusSince: number;
  pinned: boolean;
  /** newest first */
  pictures: Picture[];
}

export interface Settings {
  hiddenTitles: Tool[];
  /** pi sends nothing from these folders or anything inside them */
  ignored: string[];
  /** folder -> the localhost page to photograph for it */
  pages: Record<string, string>;
}

export interface Wall {
  demo: boolean;
  now: number;
  settings: Settings;
  cards: Card[];
}
