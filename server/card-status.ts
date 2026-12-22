import type { Reported, Status } from '../shared/types.ts';

export const UNKNOWN_AFTER_MS = 30 * 60 * 1000;

export interface CardFacts {
  /** the last thing the tool told PicsOr */
  reported: Reported;
  /** a picture of the latest result; "before" pictures and earlier results don't count */
  hasPicture: boolean;
  /** when the tool last sent anything, in milliseconds */
  lastReportAt: number;
}

export function cardStatus(facts: CardFacts, now: number): Status {
  if (facts.reported === 'finished') return facts.hasPicture ? 'done' : 'needs_picture';
  if (facts.reported === 'needs_me') return 'needs_me';
  // Only work in progress goes stale. A finished tool has no reason to keep reporting.
  return now - facts.lastReportAt >= UNKNOWN_AFTER_MS ? 'unknown' : 'working';
}
