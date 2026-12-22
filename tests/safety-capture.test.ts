import { createSocket } from 'node:dgram';
import { mkdirSync, realpathSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import dns from 'node:dns';
import net from 'node:net';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { Renderer } from '../server/render.ts';
import { call, letIn, testApp, until } from './helpers.ts';

async function site(handler: (request: IncomingMessage, response: ServerResponse) => void) {
  const seen: string[] = [];
  const server = createServer((request, response) => { seen.push(request.url ?? ''); handler(request, response); });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => { server.closeAllConnections(); server.close(); });
  return { address: `http://127.0.0.1:${(server.address() as { port: number }).port}`, seen, server };
}
const html = (response: ServerResponse, body: string) => response.writeHead(200, { 'Content-Type': 'text/html' }).end(body);
function renderer() {
  const made = new Renderer();
  onTestFinished(() => made.close());
  return made;
}

describe('Safety 8: registered pages stay on their own address', () => {
  it('photographs a normal page, including its scripts and live-reload socket', async () => {
    const page = await site((request, response) => (request.url === '/app.js'
      ? response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(`
          document.body.style.background = 'green';
          new WebSocket(location.origin.replace('http', 'ws') + '/live');`)
      : html(response, '<body><script src="/app.js"></script>')));
    let sockets = 0;
    page.server.on('upgrade', (_request, socket) => { sockets += 1; socket.destroy(); });
    const camera = renderer();
    const png = await camera.render({ kind: 'page', address: page.address });
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2400, 1500]);
    expect(page.seen).toContain('/app.js');
    expect(sockets).toBeGreaterThan(0);
    expect(camera.refused.pages).toBe(0);
  });

  it.each([
    ['a server redirect', (to: string) => (_: IncomingMessage, response: ServerResponse) => void response.writeHead(302, { Location: to }).end()],
    ['a script', (to: string) => (_: IncomingMessage, response: ServerResponse) => html(response, `<script>location.href='${to}'</script>`)],
    ['a refresh tag', (to: string) => (_: IncomingMessage, response: ServerResponse) => html(response, `<meta http-equiv="refresh" content="0;url=${to}">`)],
  ])('refuses a page that leaves through %s', async (_name, leave) => {
    // Another local port stands in for an outside site, so the test itself stays offline.
    const outside = await site((_request, response) => html(response, 'outside'));
    const page = await site(leave(`${outside.address}/landed`));
    // Control: an ordinary browser does end up there.
    const ordinary = await chromium.launch();
    const tab = await ordinary.newPage();
    await tab.goto(page.address).catch(() => {});
    await until(() => outside.seen.includes('/landed'), 'the ordinary browser to follow');
    await ordinary.close();
    outside.seen.length = 0;

    const camera = renderer();
    expect(await camera.render({ kind: 'page', address: page.address }).then(() => 'accepted', () => 'refused')).toBe('refused');
    expect(outside.seen).toEqual([]);
    expect(camera.refused.pages).toBeGreaterThan(0);
  });

  it('blocks background requests, frames, sockets and WebRTC to anywhere else', async () => {
    const outside = await site((_request, response) => html(response, 'outside'));
    const udp = createSocket('udp4');
    let packets = 0;
    udp.on('message', () => { packets += 1; });
    await new Promise<void>((done) => udp.bind(0, '127.0.0.1', done));
    onTestFinished(() => { udp.close(); });
    const page = await site((_request, response) => html(response, `
      <img src="${outside.address}/image"><iframe src="${outside.address}/frame"></iframe><img src="http://outside.invalid/image">
      <script>
        fetch('${outside.address}/fetch', { mode: 'no-cors' });
        new WebSocket('${outside.address.replace('http', 'ws')}/socket');
        const call = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp.address().port}' }] });
        call.createDataChannel('x'); call.createOffer().then((offer) => call.setLocalDescription(offer));
      </script>`));
    // Control: an ordinary browser reaches the other address and sends WebRTC packets.
    const ordinary = await chromium.launch();
    await (await ordinary.newPage()).goto(page.address);
    await until(() => packets > 0 && outside.seen.length >= 3, 'the ordinary browser to get out');
    await ordinary.close();
    await new Promise((done) => setTimeout(done, 300));
    packets = 0;
    outside.seen.length = 0;

    const camera = renderer();
    await camera.render({ kind: 'page', address: page.address });
    expect(outside.seen).toEqual([]);
    expect(packets).toBe(0);
    expect(camera.refused.pages).toBeGreaterThanOrEqual(4);
  });

  it('only registers localhost addresses, and never PicsOr itself', async () => {
    const app = await testApp({ check: letIn });
    const register = async (address: string, folder = app.root) =>
      (await call(app.port, 'POST', '/api/settings/page', { Host: app.dashboardHost }, { folder, address })).status;
    for (const address of [
      'https://example.com', 'http://example.com', 'http://localhost.example.com:3000', 'http://192.168.1.5:3000', 'http://0.0.0.0:3000',
      'file:///etc/hosts', 'javascript:alert(1)', 'http://user:pass@localhost:3000', `http://127.0.0.1:${app.port}`, `http://localhost:${app.port}`,
    ]) expect(await register(address), address).toBe(400);
    expect(await register('http://localhost:5173', 'not/a/full/path')).toBe(400);
    expect(await register('http://localhost:5173')).toBe(200);
    expect(app.store.settings().pages).toEqual({ [realpathSync(app.root)]: 'http://localhost:5173' });
  });
});

describe('before and after', () => {
  it('takes one picture at the start and one at the end, and the first never counts as the result', async () => {
    let color = 'white';
    const page = await site((_request, response) => html(response, `<body style="background:${color}">`));
    const app = await testApp({ check: letIn });
    const folder = join(app.root, 'project');
    mkdirSync(folder);
    app.store.registerPage(folder, page.address);
    const { taskId } = JSON.parse((await app.send('start', { title: 'Sample', folder: realpathSync(folder) })).body) as { taskId: string };
    const card = () => app.store.cards()[0]!;
    await until(() => card().pictures.length === 1, 'the before picture');
    expect(card()).toMatchObject({ status: 'working', pictures: [{ before: true, label: 'captured' }] });

    // The page breaks, so there is no picture of the result.
    page.server.close();
    page.server.closeAllConnections();
    await app.send('finish', { taskId });
    await app.renderer.render({ kind: 'html', content: 'wait for the queue' });
    expect(card().status).toBe('needs_picture');

    color = 'green';
    await new Promise<void>((done) => page.server.listen(Number(new URL(page.address).port), '127.0.0.1', done));
    await app.send('finish', { taskId });
    await until(() => card().status === 'done', 'Done');
    expect(card().pictures).toMatchObject([{ before: false, label: 'captured' }, { before: true }]);

    // More work in the same session needs its own picture.
    await app.send('status', { taskId, status: 'working' });
    page.server.close();
    page.server.closeAllConnections();
    await app.send('finish', { taskId });
    await app.renderer.render({ kind: 'html', content: 'wait for the queue' });
    expect(card().status).toBe('needs_picture');
  });
});

describe('Safety 7: nothing goes to the internet', () => {
  it('the server and dashboard only connect to this computer through a whole task', async () => {
    const connections: string[] = [];
    const lookups: string[] = [];
    const realConnect = net.Socket.prototype.connect;
    vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(function (this: net.Socket, ...args: any[]) {
      const options = Array.isArray(args[0]) ? args[0][0] : args[0];
      connections.push(options?.path ?? options?.host ?? 'localhost');
      return realConnect.apply(this, args as never);
    });
    const realLookup = dns.lookup;
    vi.spyOn(dns, 'lookup').mockImplementation(((name: string, ...rest: any[]) => { lookups.push(name); return (realLookup as any)(name, ...rest); }) as never);
    onTestFinished(() => { vi.restoreAllMocks(); });

    const page = await site((_request, response) => html(response, '<h1>Sample</h1>'));
    const app = await testApp();
    app.store.registerPage(app.root, page.address);
    const token = { Authorization: `Bearer ${app.token('pi')}` };

    const browser = await chromium.launch();
    onTestFinished(() => browser.close());
    const tab = await browser.newPage();
    const hosts = new Set<string>();
    tab.on('request', (request) => hosts.add(new URL(request.url()).host));
    tab.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
    await tab.goto(app.loginLink());
    const { taskId } = JSON.parse((await app.send('start', { title: 'Sample', folder: realpathSync(app.root) }, token)).body) as { taskId: string };
    await app.send('finish', { taskId }, token);
    await tab.getByText('Captured').waitFor(); // live update reached the wall
    await tab.getByRole('button', { name: 'Finished today' }).click();
    await tab.getByRole('button', { name: 'Settings' }).click();

    expect([...hosts]).toEqual([app.dashboardHost]);
    expect(app.renderer.refused).toEqual({ visuals: 0, pages: 0 });
    expect(connections.length).toBeGreaterThan(0);
    expect(connections.filter((host) => !['127.0.0.1', 'localhost'].includes(host))).toEqual([]);
    expect(lookups.filter((name) => !['127.0.0.1', 'localhost'].includes(name))).toEqual([]);
  });
});
