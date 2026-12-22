import type { Tool } from '../shared/types.ts';

/**
 * Decides whether a request may go any further. Nothing else in the server runs first.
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

export function checkRequest(request: RequestFacts, trusted: Trusted): Decision {
  const wrongPlace: Decision = { ok: false, code: 403 };
  const notSignedIn: Decision = { ok: false, code: 401 };

  // 1. Host. A website that points its own name at 127.0.0.1 (DNS rebinding) still sends its own name here.
  const expectedHost = request.area === 'send' ? trusted.sendHost : trusted.dashboardHost;
  if (request.host !== expectedHost) return wrongPlace;

  // 2 and 3 for tools. Browsers add an Origin and pages can't remove it, so any Origin means a web page.
  if (request.area === 'send') {
    if (request.origin !== undefined) return wrongPlace;
    const tool = request.token ? trusted.toolForToken(request.token) : undefined;
    return tool ? { ok: true, tool } : notSignedIn;
  }

  // 2 for the dashboard. Browsers leave Origin out of a page's own GET requests, but never out of a POST.
  const originIsFine = request.origin === undefined
    ? request.method === 'GET'
    : request.origin === `http://${trusted.dashboardHost}`;
  if (!originIsFine) return wrongPlace;

  // 3 for the dashboard. The page's own files and the login step hold no private data.
  if (request.area === 'dashboard' && !(request.session && trusted.isSession(request.session))) return notSignedIn;
  return { ok: true };
}
