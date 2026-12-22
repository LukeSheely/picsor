import type { Tool } from '../shared/types.ts';

/**
 * LUKE WRITES THIS FILE'S FUNCTION. The tests are in tests/check-request.test.ts.
 *
 * Areas:
 *   public     the dashboard's own HTML, CSS and JS. No private data.
 *   login      swapping a one-time code for a session cookie
 *   dashboard  reading the wall and changing it
 *   send       messages from pi and the desktop apps
 */
export type Area = 'public' | 'login' | 'dashboard' | 'send';

export interface RequestFacts {
  area: Area;
  method: string;
  host: string | undefined;
  origin: string | undefined;
  /** from the "Authorization: Bearer ..." header */
  token: string | undefined;
  /** from the session cookie */
  session: string | undefined;
}

export interface Trusted {
  /** e.g. "picsor.localhost:4747" */
  dashboardHost: string;
  /** e.g. "127.0.0.1:4747" */
  sendHost: string;
  toolForToken: (token: string) => Tool | undefined;
  isSession: (session: string) => boolean;
}

export type Decision =
  | { ok: true; tool?: Tool }
  /** 403: wrong Host or Origin. 401: missing or wrong token or session. */
  | { ok: false; code: 401 | 403 };

export function checkRequest(_request: RequestFacts, _trusted: Trusted): Decision {
  throw new Error('checkRequest is not written yet');
}
