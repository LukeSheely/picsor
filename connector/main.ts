import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { defaultFolders } from '../server/paths.ts';
import { MAX_VISUAL_CHARS } from '../shared/messages.ts';

/**
 * The PicsOr connector for the Claude and ChatGPT desktop apps: three tools that can only send.
 * Run it as: node connector/main.ts claude   (or chatgpt)
 *
 * Nothing the server says is passed on except a new task's own ID.
 */

const app = process.argv[2];
if (app !== 'claude' && app !== 'chatgpt') {
  console.error('Say which app this is for: claude or chatgpt');
  process.exit(1);
}

const TIMEOUT_MS = 800;
const data = process.env.PICSOR_DATA ?? defaultFolders().data;
const port = process.env.PICSOR_PORT ?? '4747';
const OFF = 'PicsOr is not available. Carry on without it.';

async function send(path: string, body: object): Promise<{ taskId?: string } | undefined> {
  try {
    const token = readFileSync(join(data, 'tokens', app!), 'utf8').trim();
    const response = await fetch(`http://127.0.0.1:${port}/api/send/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? await response.json() as { taskId?: string } : undefined;
  } catch {
    return undefined;
  }
}

const say = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const taskId = z.uuid().describe('The ID start_task returned');

serveStdio(() => {
  const server = new McpServer({ name: 'picsor', version: '0.1.0' }, {
    instructions:
      'PicsOr is the user\'s private local wall of AI tasks. For every task that produces something, call start_task first and finish_task last with one picture of the result. Call needs_me when you are waiting for the user. Never invent a result or include passwords or private details.',
  });

  server.registerTool('start_task', {
    description: 'Start a card on the user\'s PicsOr wall. Call it once at the start of a task. Returns a task ID.',
    inputSchema: z.strictObject({ title: z.string().min(1).max(120).describe('3 to 7 words, with no private details') }),
  }, async ({ title }) => say((await send('start', { title }))?.taskId ?? OFF));

  server.registerTool('needs_me', {
    description: 'Mark a task as waiting for the user, when you need an answer or approval to continue.',
    inputSchema: z.strictObject({ task_id: taskId }),
  }, async ({ task_id }) => say(await send('status', { taskId: task_id, status: 'needs_me' }) ? 'Received.' : OFF));

  server.registerTool('finish_task', {
    description:
      'Finish a task with one picture of the result: a real chart, diagram, before and after, rendered page or one-page summary. Send either content or file, not both.',
    inputSchema: z.strictObject({
      task_id: taskId,
      kind: z.enum(['svg', 'html']).optional().describe('What content is'),
      content: z.string().min(1).max(MAX_VISUAL_CHARS).optional()
        .describe('A self-contained 1200x750 SVG or HTML page. Inline styles only: no scripts, links or outside images.'),
      file: z.string().min(1).max(200).optional().describe('Or the name of an image already in the PicsOr Inbox folder'),
    }),
  }, async ({ task_id, kind, content, file }) => {
    if (!content === !file) return { ...say('Send either content or file.'), isError: true };
    const visual = file ? { kind: 'inbox', name: file } : { kind: kind ?? (content!.trimStart().startsWith('<svg') ? 'svg' : 'html'), content };
    return say(await send('finish', { taskId: task_id, visual }) ? 'Received.' : OFF);
  });

  return server;
});
