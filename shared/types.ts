export type Tool = 'pi' | 'claude' | 'chatgpt';
export type Status = 'working' | 'needs_me' | 'needs_picture' | 'done' | 'unknown';
export type Reported = 'working' | 'needs_me' | 'finished';
export type Label = 'captured' | 'made_by_ai';

export interface Picture {
  id: string;
  label: Label;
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

export interface Wall {
  demo: boolean;
  now: number;
  hiddenTitles: Tool[];
  cards: Card[];
}
