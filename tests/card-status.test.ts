import { expect, it } from 'vitest';
import { cardStatus, UNKNOWN_AFTER_MS } from '../server/card-status.ts';

// Luke's part 2. Rules:
//   finished with a picture     -> done
//   finished without a picture  -> needs_picture
//   needs_me                    -> needs_me, however long ago
//   working                     -> working, or unknown after 30 minutes without a report

const now = 1_800_000_000_000;
const recent = now - 60_000;
const longAgo = now - 5 * UNKNOWN_AFTER_MS;

it('finished with a picture is done', () => expect(cardStatus({ reported: 'finished', hasPicture: true, lastReportAt: recent }, now)).toBe('done'));
it('finished without a picture needs one', () => expect(cardStatus({ reported: 'finished', hasPicture: false, lastReportAt: recent }, now)).toBe('needs_picture'));
it('done stays done', () => expect(cardStatus({ reported: 'finished', hasPicture: true, lastReportAt: longAgo }, now)).toBe('done'));
it('needs picture stays needs picture', () => expect(cardStatus({ reported: 'finished', hasPicture: false, lastReportAt: longAgo }, now)).toBe('needs_picture'));
it('needs me stays needs me', () => expect(cardStatus({ reported: 'needs_me', hasPicture: false, lastReportAt: longAgo }, now)).toBe('needs_me'));
it('a recent report of work is working', () => expect(cardStatus({ reported: 'working', hasPicture: false, lastReportAt: recent }, now)).toBe('working'));
it('an old picture does not make working work done', () => expect(cardStatus({ reported: 'working', hasPicture: true, lastReportAt: recent }, now)).toBe('working'));
it('one millisecond before 30 minutes is still working', () => expect(cardStatus({ reported: 'working', hasPicture: false, lastReportAt: now - UNKNOWN_AFTER_MS + 1 }, now)).toBe('working'));
it('exactly 30 minutes is unknown', () => expect(cardStatus({ reported: 'working', hasPicture: false, lastReportAt: now - UNKNOWN_AFTER_MS }, now)).toBe('unknown'));
it('unknown even if it has an old picture', () => expect(cardStatus({ reported: 'working', hasPicture: true, lastReportAt: longAgo }, now)).toBe('unknown'));
