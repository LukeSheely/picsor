import { describe, expect, it } from 'vitest';
import { checkRequest, type RequestFacts, type Trusted } from '../server/check-request.ts';

// Luke's part 1. Rules, in order:
//   1. Host must match exactly: sendHost for "send", dashboardHost for the other areas. If not, 403.
//   2. "send" must have no Origin, because pi and the desktop apps aren't web pages.
//      Other areas: an Origin must be exactly http://<dashboardHost>.
//      A missing Origin is fine only for GET, because browsers leave it out there. If not, 403.
//   3. "send" needs a valid token, and the decision says which tool it belongs to.
//      "dashboard" needs a valid session. If not, 401.
//      "public" and "login" need nothing more.

const trusted: Trusted = {
  dashboardHost: 'picsor.localhost:4747',
  sendHost: '127.0.0.1:4747',
  toolForToken: (token) => (token === 'pi-token' ? 'pi' : undefined),
  isSession: (session) => session === 'my-session',
};
const blank = { origin: undefined, token: undefined, session: undefined };
const send: RequestFacts = { ...blank, area: 'send', method: 'POST', host: '127.0.0.1:4747', token: 'pi-token' };
const view: RequestFacts = { ...blank, area: 'dashboard', method: 'GET', host: 'picsor.localhost:4747', session: 'my-session' };
const change: RequestFacts = { ...view, method: 'POST', origin: 'http://picsor.localhost:4747' };
const check = (facts: RequestFacts) => checkRequest(facts, trusted);

describe('accepts', () => {
  it('a tool with its token, and says which tool it is', () => expect(check(send)).toEqual({ ok: true, tool: 'pi' }));
  it('reading the wall with a session', () => expect(check(view)).toMatchObject({ ok: true }));
  it('changing the wall with a session and the right Origin', () => expect(check(change)).toMatchObject({ ok: true }));
  it('opening the page without a session', () => expect(check({ ...view, area: 'public', session: undefined })).toMatchObject({ ok: true }));
  it('logging in without a session', () => expect(check({ ...change, area: 'login', session: undefined })).toMatchObject({ ok: true }));
});

describe('rejects with 403', () => {
  it.each([undefined, 'evil.example', '127.0.0.1', '127.0.0.1:9999', 'picsor.localhost:4747', '127.0.0.1:4747.evil.example'])(
    'sending with Host %s', (host) => expect(check({ ...send, host })).toEqual({ ok: false, code: 403 }));
  it.each(['public', 'login', 'dashboard'] as const)(
    'a wrong Host in the %s area', (area) => expect(check({ ...change, area, host: 'evil.example:4747' })).toEqual({ ok: false, code: 403 }));
  it('the dashboard opened at 127.0.0.1', () => expect(check({ ...view, host: '127.0.0.1:4747' })).toEqual({ ok: false, code: 403 }));
  it.each(['https://evil.example', 'http://127.0.0.1:4747', 'null'])(
    'sending from a web page at %s', (origin) => expect(check({ ...send, origin })).toEqual({ ok: false, code: 403 }));
  it.each(['https://evil.example', 'http://localhost:3000', 'https://picsor.localhost:4747', 'null', ''])(
    'a change from Origin "%s"', (origin) => expect(check({ ...change, origin })).toEqual({ ok: false, code: 403 }));
  it('reading from another Origin', () => expect(check({ ...view, origin: 'http://localhost:3000' })).toEqual({ ok: false, code: 403 }));
  it('a change with no Origin', () => expect(check({ ...change, origin: undefined })).toEqual({ ok: false, code: 403 }));
  it('a wrong Host even when the token is also wrong', () => expect(check({ ...send, host: 'evil.example', token: 'x' })).toEqual({ ok: false, code: 403 }));
});

describe('rejects with 401', () => {
  it.each([undefined, '', 'wrong'])('sending with token "%s"', (token) => expect(check({ ...send, token })).toEqual({ ok: false, code: 401 }));
  it.each([undefined, '', 'wrong'])('the dashboard with session "%s"', (session) => expect(check({ ...view, session })).toEqual({ ok: false, code: 401 }));
  it('a sending token used to read the wall', () => expect(check({ ...view, session: undefined, token: 'pi-token' })).toEqual({ ok: false, code: 401 }));
  it('a dashboard session used to send', () => expect(check({ ...send, token: undefined, session: 'my-session' })).toEqual({ ok: false, code: 401 }));
});
