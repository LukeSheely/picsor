import type { Reported, Status } from '../shared/types.ts';

/** LUKE WRITES THIS FILE'S FUNCTION. The tests are in tests/card-status.test.ts. */

export const UNKNOWN_AFTER_MS = 30 * 60 * 1000;

export interface CardFacts {
  /** the last thing the tool told PicsOr */
  reported: Reported;
  hasPicture: boolean;
  /** when the tool last sent anything, in milliseconds */
  lastReportAt: number;
}

export function cardStatus(_facts: CardFacts, _now: number): Status {
  throw new Error('cardStatus is not written yet');
}
