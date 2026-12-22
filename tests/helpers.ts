import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { startApp, type Options } from '../server/app.ts';
import type { Tool, Wall } from '../shared/types.ts';

/** Lets every request in as pi. Only for tests about something other than the request check. */
export const letIn: NonNullable<Options['check']> = () => ({ ok: true, tool: 'pi' });
/** Gives every card one status. Only for tests about something other than status. */
export const sameStatus: NonNullable<Options['status']> = () => 'working';

export function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'picsor-test-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export async function testApp(options: Partial<Options> = {}) {
  const root = temporaryFolder();
  const folders = { data: join(root, 'data'), inbox: join(root, 'inbox') };
  const app = await startApp({ folders, port: 0, ...options });
  onTestFinished(() => app.close());
  const token = (tool: Tool) => readFileSync(join(folders.data, 'tokens', tool), 'utf8');
  const sendHost = `127.0.0.1:${app.port}`;
  const dashboardHost = `picsor.localhost:${app.port}`;

  return {
    ...app, root, folders, token, sendHost, dashboardHost,
    send: (path: string, body: unknown, headers: Record<string, string> = {}) =>
      call(app.port, 'POST', `/api/send/${path}`, { Host: sendHost, ...headers }, body),
    async wall(): Promise<Wall> {
      return JSON.parse((await call(app.port, 'GET', '/api/wall', { Host: dashboardHost })).body) as Wall;
    },
  };
}

/** Plain HTTP, because fetch() doesn't allow a fake Host header. */
export function call(port: number, method: string, path: string, headers: Record<string, string>, body?: unknown) {
  return new Promise<{ status: number; body: string; headers: NodeJS.Dict<string | string[]> }>((done, fail) => {
    const outgoing = request({ host: '127.0.0.1', port, method, path, agent: false, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers } }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { text += chunk; });
      response.on('end', () => done({ status: response.statusCode ?? 0, body: text, headers: response.headers }));
    });
    outgoing.on('error', fail);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

export async function until(check: () => boolean | Promise<boolean>, what: string) {
  for (let tries = 0; tries < 200; tries += 1) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
}
