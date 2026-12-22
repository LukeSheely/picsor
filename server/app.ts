import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { z } from 'zod';
import * as messages from '../shared/messages.ts';
import type { Tool, Wall } from '../shared/types.ts';
import { cardStatus } from './card-status.ts';
import { checkRequest, type Area } from './check-request.ts';
import { readInboxImage, removeInboxFile } from './inbox.ts';
import type { Folders } from './paths.ts';
import { RateLimit } from './rate-limit.ts';
import { Renderer } from './render.ts';
import { Store } from './store.ts';
import { loadTokens, Logins } from './tokens.ts';

export interface Options {
  folders: Folders;
  port: number;
  demo?: boolean;
  /** Tests can swap these two in. The real app always uses the defaults. */
  check?: typeof checkRequest;
  status?: typeof cardStatus;
}

const COOKIE = 'picsor_session';
const MAX_BODY = 1024 * 1024;
const DASHBOARD = join(import.meta.dirname, '..', 'dashboard', 'dist');

const SAFE_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

/** A refusal with a status code. It never includes what was sent. */
class Refused extends Error {
  readonly code: number;
  constructor(code: number) {
    super('Refused');
    this.code = code;
  }
}

export async function startApp(options: Options) {
  const store = new Store(options.folders, options.status ?? cardStatus);
  const toolForToken = loadTokens(options.folders.data);
  const logins = new Logins();
  const limits = new RateLimit();
  const renderer = new Renderer();
  const watchers = new Set<ServerResponse>();
  const check = options.check ?? checkRequest;
  let port = options.port;

  const changed = () => { for (const watcher of watchers) watcher.write('data: changed\n\n'); };

  /** Turn a visual into a PNG after the sender has had its reply. */
  async function addVisual(taskId: string, visual: messages.Visual) {
    try {
      let png: Buffer;
      if (visual.kind === 'inbox') {
        png = await renderer.render({ kind: 'image', ...readInboxImage(store.inbox, visual.name) });
      } else {
        png = await renderer.render(visual);
      }
      // An AI sent this or chose the file, so it isn't proof of a real result.
      if (store.addPicture(taskId, 'made_by_ai', png) && visual.kind === 'inbox') removeInboxFile(store.inbox, visual.name);
    } catch {
      // The card keeps showing Needs picture. Nothing about the visual is logged.
    }
    changed();
  }

  const send = (tool: Tool, path: string, body: unknown): unknown => {
    if (path === '/api/send/start') {
      const message = tool === 'pi' ? read(messages.piStartMessage, body) : read(messages.startMessage, body);
      const taskId = store.startTask(tool, message.title, 'folder' in message ? message.folder as string : undefined);
      changed();
      return { taskId };
    }
    // The reply is the same whether or not the task exists, so a tool can't probe for others' tasks.
    if (path === '/api/send/status') {
      const message = read(messages.statusMessage, body);
      store.report(tool, message.taskId, message.status);
    } else if (path === '/api/send/finish') {
      const message = read(messages.finishMessage, body);
      const found = store.report(tool, message.taskId, 'finished');
      if (found && message.visual) void addVisual(message.taskId, message.visual);
    } else throw new Refused(404);
    changed();
    return { received: true };
  };

  const wall = (): Wall => ({
    demo: options.demo ?? false,
    now: Date.now(),
    hiddenTitles: store.hiddenTitles(),
    cards: store.cards(),
  });

  const change = (path: string, body: unknown): unknown => {
    if (path === '/api/cards/delete') store.deleteCard(read(messages.cardMessage, body).cardId);
    else if (path === '/api/cards/pin') {
      const message = read(messages.pinMessage, body);
      store.pin(message.cardId, message.pinned);
    } else if (path === '/api/pictures/delete') store.deletePicture(read(messages.pictureMessage, body).pictureId);
    else if (path === '/api/settings/hide-titles') {
      const message = read(messages.hideTitlesMessage, body);
      store.hideTitles(message.tool, message.hidden);
    } else if (path === '/api/delete-everything') {
      read(messages.emptyMessage, body);
      store.deleteEverything();
    } else throw new Refused(404);
    changed();
    return { ok: true };
  };

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const path = (request.url ?? '/').split('?')[0]!;
    const method = request.method ?? '';
    const area = areaOf(path);
    const decision = check(
      {
        area,
        method,
        host: request.headers.host,
        origin: request.headers.origin,
        token: /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1],
        session: new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(request.headers.cookie ?? '')?.[1],
      },
      { dashboardHost: `picsor.localhost:${port}`, sendHost: `127.0.0.1:${port}`, toolForToken, isSession: logins.isSession },
    );
    if (!decision.ok) throw new Refused(decision.code);

    if (area === 'send') {
      if (!decision.tool) throw new Refused(401);
      if (!limits.allow(decision.tool, 60)) throw new Refused(429);
      if (method !== 'POST') throw new Refused(405);
      return json(response, send(decision.tool, path, await readJson(request)));
    }
    if (area === 'login') {
      if (!limits.allow('login', 10)) throw new Refused(429);
      if (method !== 'POST') throw new Refused(405);
      const session = logins.redeem(read(messages.loginMessage, await readJson(request)).code);
      if (!session) throw new Refused(401);
      response.setHeader('Set-Cookie', `${COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`);
      return json(response, { ok: true });
    }
    if (area === 'dashboard') {
      if (!limits.allow('dashboard', 600)) throw new Refused(429);
      if (method === 'POST') return json(response, change(path, await readJson(request)));
      if (method !== 'GET') throw new Refused(405);
      if (path === '/api/wall') return json(response, wall());
      if (path === '/api/events') return watch(response);
      const picture = /^\/api\/pictures\/([0-9a-f-]{36})$/.exec(path);
      const png = picture && store.picture(picture[1]!);
      if (!png) throw new Refused(404);
      return void response.writeHead(200, { 'Content-Type': 'image/png' }).end(png);
    }
    if (method !== 'GET') throw new Refused(405);
    servePublic(path, response);
  }

  function watch(response: ServerResponse) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(': connected\n\n');
    watchers.add(response);
    response.on('close', () => watchers.delete(response));
  }

  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, (request, response) => {
    for (const [name, value] of Object.entries(SAFE_HEADERS)) response.setHeader(name, value);
    handle(request, response).catch((error: unknown) => {
      if (response.headersSent) return void response.destroy();
      // An unexpected error becomes a refusal, so a bug can't let a request through.
      const code = error instanceof Refused ? error.code : 500;
      response.writeHead(code, { 'Content-Type': 'application/json', Connection: 'close' }).end('{"error":"refused"}');
    });
  });

  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
  const address = server.address();
  if (address && typeof address === 'object') port = address.port;

  store.deleteOld();
  const cleanup = setInterval(() => { store.deleteOld(); changed(); }, 60 * 60 * 1000);
  const keepAlive = setInterval(() => { for (const watcher of watchers) watcher.write(': still here\n\n'); }, 25_000);

  return {
    port,
    server,
    store,
    renderer,
    /** The code is after the #, which browsers never send to a server. */
    loginLink: () => `http://picsor.localhost:${port}/#${logins.newCode()}`,
    async close() {
      clearInterval(cleanup);
      clearInterval(keepAlive);
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await renderer.close();
      store.close();
    },
  };
}

function areaOf(path: string): Area {
  if (path.startsWith('/api/send/')) return 'send';
  if (path === '/api/login') return 'login';
  if (path.startsWith('/api')) return 'dashboard';
  return 'public';
}

function read<T extends z.ZodType>(shape: T, body: unknown): z.infer<T> {
  const result = shape.safeParse(body);
  if (!result.success) throw new Refused(400);
  return result.data;
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new Refused(415);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Refused(413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Refused(400);
  }
}

function json(response: ServerResponse, body: unknown) {
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

const FILE_TYPES: Record<string, string> = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };

function servePublic(path: string, response: ServerResponse) {
  // Only the page and flat file names in assets/, so no path can climb out of the folder.
  const asset = /^\/assets\/([\w-]+\.(js|css|svg))$/.exec(path);
  if (path !== '/' && !asset) throw new Refused(404);
  const file = asset ? join(DASHBOARD, 'assets', asset[1]!) : join(DASHBOARD, 'index.html');
  if (!existsSync(file)) throw new Refused(404);
  response.writeHead(200, { 'Content-Type': `${asset ? FILE_TYPES[asset[2]!] : 'text/html'}; charset=utf-8` }).end(readFileSync(file));
}
