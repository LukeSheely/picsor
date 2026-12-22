import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { temporaryFolder, testApp, until } from './helpers.ts';

// These run the real pi program with the real extension. Only the AI is fake: a tiny local
// server that plays back scripted replies. pi uses an empty config folder, so none of the
// user's sessions, sign-ins or settings are involved.

const hasPi = spawnSync('pi', ['--version'], { shell: process.platform === 'win32' }).status === 0;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';

type Reply = { text: string } | { tool: string; args: object };

async function fakeAi(replies: Reply[]) {
  const asked: string[] = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += String(chunk);
    if (request.method !== 'POST') return void response.writeHead(404).end();
    asked.push(body);
    const reply = replies[asked.length - 1] ?? { text: 'Done.' };
    const piece = (delta: object, finish: string | null) =>
      response.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'fake', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if ('text' in reply) piece({ role: 'assistant', content: reply.text }, null);
    else piece({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${asked.length}`, type: 'function', function: { name: reply.tool, arguments: JSON.stringify(reply.args) } }] }, null);
    piece({}, 'text' in reply ? 'stop' : 'tool_calls');
    response.end('data: [DONE]\n\n');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => { server.closeAllConnections(); server.close(); });
  return { address: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, asked };
}

const EXTENSION = join(import.meta.dirname, '..', 'pi-extension');

function runPi(aiAddress: string, project: string, env: Record<string, string>, installed = false) {
  const config = temporaryFolder();
  writeFileSync(join(config, 'models.json'), JSON.stringify({
    providers: { fake: { baseUrl: aiAddress, api: 'openai-completions', apiKey: 'fake', models: [{ id: 'fake' }] } },
  }));
  if (installed) {
    mkdirSync(join(config, 'extensions'));
    symlinkSync(EXTENSION, join(config, 'extensions', 'picsor'), 'junction');
  }
  const child = spawn('pi', [
    '--agent-dir', config, ...(installed ? [] : ['--no-extensions', '-e', join(EXTENSION, 'index.ts')]),
    '--no-session', '--offline', '--no-context-files', '--no-skills', '--model', 'fake/fake', '-p', 'made-up private prompt',
  ], { cwd: project, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  return new Promise<{ code: number | null; output: string }>((done) => child.on('close', (code) => done({ code, output })));
}

function project() {
  const folder = join(temporaryFolder(), 'sample-project');
  mkdirSync(folder);
  return folder;
}

describe.skipIf(!hasPi)('pi', () => {
  it('reports a task by itself, is asked once for a missing picture, and becomes Done', async () => {
    const app = await testApp();
    const ai = await fakeAi([
      { tool: 'picsor_report', args: { title: 'Sample pi task' } },
      { tool: 'bash', args: { command: 'echo sample' } },
      { text: 'Finished.' },
      { tool: 'picsor_report', args: { title: 'Sample pi task', kind: 'svg', content: SVG } },
      { text: 'Sent.' },
    ]);
    const result = await runPi(ai.address, project(), { PICSOR_DATA: app.folders.data, PICSOR_PORT: String(app.port) });
    expect(result.code, result.output).toBe(0);
    expect(ai.asked).toHaveLength(5);
    expect(ai.asked[3]).toContain('The task has no picture yet');
    await until(() => app.store.cards()[0]?.status === 'done', 'Done');
    const cards = app.store.cards();
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ tool: 'pi', title: 'Sample pi task', pictures: [{ label: 'made_by_ai' }] });
    expect(cards[0]!.folder).toMatch(/sample-project$/);
    expect(JSON.stringify(cards)).not.toContain('private prompt');
  });

  it('shows Needs picture when the AI ignores the reminder, without nagging', async () => {
    const app = await testApp();
    const ai = await fakeAi([{ tool: 'bash', args: { command: 'echo sample' } }, { text: 'Finished.' }, { text: 'No.' }]);
    await runPi(ai.address, project(), { PICSOR_DATA: app.folders.data, PICSOR_PORT: String(app.port) });
    expect(ai.asked).toHaveLength(3);
    expect(app.store.cards()[0]).toMatchObject({ status: 'needs_picture', title: 'pi task in sample-project' });
  });

  it('works when installed the way the README says', async () => {
    const app = await testApp();
    const ai = await fakeAi([{ text: 'Finished.' }]);
    const result = await runPi(ai.address, project(), { PICSOR_DATA: app.folders.data, PICSOR_PORT: String(app.port) }, true);
    expect(result.code, result.output).toBe(0);
    expect(app.store.cards()[0]).toMatchObject({ tool: 'pi', status: 'needs_picture' });
  });

  it('Safety 6: an ignored folder sends nothing', async () => {
    const app = await testApp();
    const folder = project();
    const inside = join(folder, 'inside');
    mkdirSync(inside);
    let connections = 0;
    app.server.on('connection', () => { connections += 1; });
    const env = { PICSOR_DATA: app.folders.data, PICSOR_PORT: String(app.port) };
    const replies: Reply[] = [{ tool: 'bash', args: { command: 'echo sample' } }, { text: 'Finished.' }];

    app.store.ignore(folder, true);
    for (const place of [folder, inside]) {
      const ai = await fakeAi(replies);
      expect((await runPi(ai.address, place, env)).code).toBe(0);
      expect(ai.asked).toHaveLength(2);
      expect(ai.asked[0]).not.toContain('picsor_report'); // the AI isn't even told PicsOr exists
    }
    // Settings that can't be read are treated the same way.
    writeFileSync(join(app.folders.data, 'settings.json'), 'damaged');
    expect((await runPi((await fakeAi(replies)).address, folder, env)).code).toBe(0);
    expect(connections).toBe(0);

    // Control: the same run does connect once the folder is no longer ignored.
    writeFileSync(join(app.folders.data, 'settings.json'), '{}');
    await runPi((await fakeAi(replies)).address, folder, env);
    expect(connections).toBeGreaterThan(0);
  });

  it('Safety 12: pi finishes normally when PicsOr is off, stuck or not set up', async () => {
    const app = await testApp();
    const replies: Reply[] = [{ tool: 'bash', args: { command: 'echo sample' } }, { text: 'All finished.' }];
    const run = async (env: Record<string, string>) => {
      const ai = await fakeAi(replies);
      const result = await runPi(ai.address, project(), env);
      return { ...result, asked: ai.asked.length };
    };
    const stuck = createServer(() => { /* never answers */ });
    await new Promise<void>((done) => stuck.listen(0, '127.0.0.1', done));
    onTestFinished(() => { stuck.closeAllConnections(); stuck.close(); });

    const cases: Record<string, string>[] = [
      { PICSOR_DATA: app.folders.data, PICSOR_PORT: '1' },
      { PICSOR_DATA: app.folders.data, PICSOR_PORT: String((stuck.address() as { port: number }).port) },
      { PICSOR_DATA: join(app.root, 'missing') },
    ];
    for (const env of cases) {
      const result = await run(env);
      expect(result.code, result.output).toBe(0);
      expect(result.output.trim()).toBe('All finished.');
      expect(result.asked).toBe(2); // and no extra AI use
    }
  });
});
