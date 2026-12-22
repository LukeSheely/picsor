import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testApp, until } from './helpers.ts';

/** Talks to the real connector process the way a desktop app does: one JSON message per line. */
async function connector(app: 'claude' | 'chatgpt', env: Record<string, string>) {
  const child = spawn(process.execPath, [join(import.meta.dirname, '..', 'connector', 'main.ts'), app], { env: { ...process.env, ...env } });
  onTestFinished(() => { child.kill(); });
  const waiting = new Map<number, (message: { result?: any; error?: any }) => void>();
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = JSON.parse(line) as { id: number; result?: any; error?: any };
    waiting.get(message.id)?.(message);
  });
  let next = 0;
  const ask = (method: string, params: object) => new Promise<{ result?: any; error?: any }>((done) => {
    next += 1;
    waiting.set(next, done);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: next, method, params })}\n`);
  });
  await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  return {
    tools: async () => (await ask('tools/list', {})).result.tools as { name: string }[],
    call: async (name: string, args: object) => (await ask('tools/call', { name, arguments: args })).result as { content: { text: string }[]; isError?: boolean },
  };
}

const HTML = '<h1>Sample result</h1>';

describe('connector', () => {
  it('has exactly three tools and takes a task from Working to Done', async () => {
    const app = await testApp();
    const env = { PICSOR_DATA: app.folders.data, PICSOR_PORT: String(app.port) };
    const claude = await connector('claude', env);
    expect((await claude.tools()).map((tool) => tool.name)).toEqual(['start_task', 'needs_me', 'finish_task']);

    const task_id = (await claude.call('start_task', { title: 'Sample chat task' })).content[0]!.text;
    expect(app.store.cards()[0]).toMatchObject({ id: task_id, tool: 'claude', status: 'working', folder: null });
    await claude.call('needs_me', { task_id });
    expect(app.store.cards()[0]!.status).toBe('needs_me');
    await claude.call('finish_task', { task_id, kind: 'html', content: HTML });
    await until(() => app.store.cards()[0]!.status === 'done', 'Done');
    expect(app.store.cards()[0]!.pictures[0]!.label).toBe('made_by_ai');
  });

  it('Safety 3: no tool returns or changes another tool\'s task', async () => {
    const app = await testApp();
    const env = { PICSOR_DATA: app.folders.data, PICSOR_PORT: String(app.port) };
    const secret = app.store.startTask('claude', 'zebra-sample', undefined);
    const chatgpt = await connector('chatgpt', env);
    const replies = [
      await chatgpt.call('needs_me', { task_id: secret }),
      await chatgpt.call('finish_task', { task_id: secret, content: HTML }),
      await chatgpt.call('finish_task', { task_id: '00000000-0000-4000-8000-000000000000', content: HTML }),
      await chatgpt.call('finish_task', { task_id: secret, file: 'missing.png' }),
    ];
    for (const reply of replies) expect(reply.content).toEqual([{ type: 'text', text: 'Received.' }]);
    const started = await chatgpt.call('start_task', { title: 'Another sample' });
    expect(started.content[0]!.text).toMatch(/^[0-9a-f-]{36}$/);
    expect(started.content[0]!.text).not.toBe(secret);
    expect(app.store.cards().find((card) => card.id === secret)).toMatchObject({ status: 'working', pictures: [] });
  });

  it('refuses extra fields, and says to carry on when PicsOr is off', async () => {
    const app = await testApp();
    const claude = await connector('claude', { PICSOR_DATA: app.folders.data, PICSOR_PORT: '1' });
    expect((await claude.call('start_task', { title: 'Sample', chat: 'made-up private text' })).isError).toBe(true);
    const start = Date.now();
    expect((await claude.call('start_task', { title: 'Sample' })).content[0]!.text).toBe('PicsOr is not available. Carry on without it.');
    expect(Date.now() - start).toBeLessThan(1_000);
  });
});
