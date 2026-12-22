import { connect, createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { describe, expect, it } from 'vitest';
import { call, letIn, sameStatus, testApp } from './helpers.ts';

function canConnect(host: string, port: number) {
  return new Promise<boolean>((done) => {
    const socket = connect({ host, port, timeout: 2_000 });
    socket.on('connect', () => { socket.destroy(); done(true); });
    socket.on('timeout', () => { socket.destroy(); done(false); });
    socket.on('error', () => done(false));
  });
}

describe('Safety 1: other devices cannot reach the server', () => {
  it('listens on 127.0.0.1 and refuses this computer\'s network addresses', async (test) => {
    const app = await testApp();
    expect(app.server.address()).toMatchObject({ address: '127.0.0.1' });
    expect(await canConnect('127.0.0.1', app.port)).toBe(true);

    const addresses = Object.values(networkInterfaces()).flat().filter((a) => a && !a.internal && a.family === 'IPv4').map((a) => a!.address);
    if (addresses.length === 0) return test.skip('no network connection to test with');

    // Control: a server open to the network can be reached this way, so a refusal means something.
    const openServer = createServer((socket) => socket.end()).listen(0, '0.0.0.0');
    await new Promise((done) => openServer.once('listening', done));
    const openPort = (openServer.address() as { port: number }).port;
    for (const address of addresses) {
      expect(await canConnect(address, openPort)).toBe(true);
      expect(await canConnect(address, app.port)).toBe(false);
    }
    openServer.close();
  });
});

describe('Safety 2: bad requests are rejected (needs Luke\'s request check)', () => {
  it('rejects a missing token, wrong token, wrong Host and wrong Origin, and stores nothing', async () => {
    const app = await testApp({ status: sameStatus });
    const good = { Authorization: `Bearer ${app.token('pi')}` };
    const start = (headers: Record<string, string>) => app.send('start', { title: 'Sample' }, headers).then((r) => r.status);
    expect(await start({})).toBe(401);
    expect(await start({ Authorization: 'Bearer wrong' })).toBe(401);
    expect(await start({ ...good, Host: `evil.example:${app.port}` })).toBe(403);
    expect(await start({ ...good, Origin: 'https://evil.example' })).toBe(403);
    expect(app.store.cards()).toEqual([]);
    expect(await start(good)).toBe(200);
    expect(app.store.cards()).toHaveLength(1);
  });

  it('never sends open CORS headers', async () => {
    const app = await testApp();
    const reply = await call(app.port, 'OPTIONS', '/api/wall', { Host: app.dashboardHost, Origin: 'https://evil.example' });
    expect(reply.status).toBe(403);
    expect(Object.keys(reply.headers).filter((name) => name.startsWith('access-control'))).toEqual([]);
  });
});

describe('Safety 3: tools can send but not read (needs Luke\'s request check)', () => {
  it('refuses every read and change made with a sending token', async () => {
    const app = await testApp({ status: sameStatus });
    const headers = { Host: app.dashboardHost, Authorization: `Bearer ${app.token('pi')}` };
    const origin = { Origin: `http://${app.dashboardHost}` };
    const id = '00000000-0000-4000-8000-000000000000';
    for (const path of ['/api/wall', '/api/events', `/api/pictures/${id}`]) {
      expect((await call(app.port, 'GET', path, headers)).status).toBe(401);
    }
    for (const path of ['/api/cards/delete', '/api/cards/pin', '/api/pictures/delete', '/api/settings/hide-titles', '/api/delete-everything']) {
      expect((await call(app.port, 'POST', path, { ...headers, ...origin }, {})).status).toBe(401);
    }
  });

  it('gives the same reply for another tool\'s task as for a made-up one, and changes neither', async () => {
    const app = await testApp({ status: sameStatus });
    const as = (tool: 'pi' | 'claude') => ({ Authorization: `Bearer ${app.token(tool)}` });
    const { taskId } = JSON.parse((await app.send('start', { title: 'Sample' }, as('claude'))).body) as { taskId: string };
    const before = app.store.cards();
    const theirs = await app.send('finish', { taskId }, as('pi'));
    const madeUp = await app.send('finish', { taskId: '00000000-0000-4000-8000-000000000000' }, as('pi'));
    expect([theirs.status, theirs.body]).toEqual([madeUp.status, madeUp.body]);
    expect(theirs.body).toBe('{"received":true}');
    expect(app.store.cards()).toEqual(before);
  });

  it('lets a login link work once, and sets a protected cookie', async () => {
    const app = await testApp({ status: sameStatus });
    const code = new URL(app.loginLink()).hash.slice(1);
    const headers = { Host: app.dashboardHost, Origin: `http://${app.dashboardHost}` };
    const first = await call(app.port, 'POST', '/api/login', headers, { code });
    expect(first.status).toBe(200);
    const cookie = String(first.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect((await call(app.port, 'POST', '/api/login', headers, { code })).status).toBe(401);
    expect((await call(app.port, 'GET', '/api/wall', { Host: app.dashboardHost, Cookie: cookie.split(';')[0]! })).status).toBe(200);
  });
});

describe('Safety 5: extra fields are rejected and not stored', () => {
  it.each([
    ['start', { title: 'Sample', chatText: 'made-up private text' }],
    ['start', { title: 'Sample', tool: 'claude' }],
    ['start', { title: 'x'.repeat(121) }],
    ['status', { taskId: '00000000-0000-4000-8000-000000000000', status: 'working', prompt: 'made-up' }],
    ['status', { taskId: '00000000-0000-4000-8000-000000000000', status: 'done' }],
    ['finish', { taskId: '00000000-0000-4000-8000-000000000000', visual: { kind: 'svg', content: '<svg/>', notes: 'made-up' } }],
  ])('%s %j', async (path, body) => {
    const app = await testApp({ check: letIn, status: sameStatus });
    const reply = await app.send(path, body);
    expect(reply.status).toBe(400);
    expect(reply.body).toBe('{"error":"refused"}');
    expect(app.store.cards()).toEqual([]);
  });

  it('only pi may send a folder', async () => {
    const app = await testApp({ check: () => ({ ok: true, tool: 'claude' }), status: sameStatus });
    expect((await app.send('start', { title: 'Sample', folder: '/sample' })).status).toBe(400);
  });

  it('refuses messages that are too large or not JSON, and slows down a noisy sender', async () => {
    const app = await testApp({ check: letIn, status: sameStatus });
    const large = await app.send('start', { title: 'x'.repeat(1_100_000) }).then((r) => r.status, () => 'disconnected');
    expect([413, 'disconnected']).toContain(large);
    expect((await app.send('start', { title: 'Sample' }, { 'Content-Type': 'text/plain' })).status).toBe(415);
    const replies = [];
    for (let i = 0; i < 60; i += 1) replies.push((await app.send('start', { title: 'Sample' })).status);
    expect(replies).toContain(200);
    expect(replies.at(-1)).toBe(429);
  });
});
