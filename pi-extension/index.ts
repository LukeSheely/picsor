import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, sep } from 'node:path';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';

/**
 * Tells PicsOr what pi is doing. One card per pi session.
 *
 * It sends only a title, a status, the project folder and a visual. It never reads your prompts,
 * pi's replies or your files. If PicsOr is off, every message fails quietly and pi carries on.
 */

const TIMEOUT_MS = 800;
const HEARTBEAT_MS = 5 * 60 * 1000;

const HOME = homedir();
const DATA = process.env.PICSOR_DATA
  ?? (process.platform === 'darwin' ? join(HOME, 'Library', 'Application Support', 'PicsOr')
    : process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? join(HOME, 'AppData', 'Local'), 'PicsOr')
      : join(process.env.XDG_DATA_HOME ?? join(HOME, '.local', 'share'), 'PicsOr'));
const SERVER = `http://127.0.0.1:${process.env.PICSOR_PORT ?? 4747}/api/send/`;

const isInside = (folder: string, parents: string[]) => parents.some((parent) => folder === parent || folder.startsWith(parent + sep));

/** Undefined means send nothing: PicsOr isn't set up, the folder is ignored, or the settings can't be read. */
function lookUp(cwd: string): { folder: string; token: string; hasPage: boolean } | undefined {
  try {
    const folder = realpathSync(cwd);
    const token = readFileSync(join(DATA, 'tokens', 'pi'), 'utf8').trim();
    const file = join(DATA, 'settings.json');
    const settings = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as { ignored?: string[]; pages?: Record<string, string> } : {};
    if (isInside(folder, settings.ignored ?? [])) return undefined;
    return { folder, token, hasPage: isInside(folder, Object.keys(settings.pages ?? {})) };
  } catch {
    return undefined;
  }
}

export default function picsor(pi: ExtensionAPI) {
  let project: ReturnType<typeof lookUp>;
  let taskId: string | undefined;
  let title: string | undefined;
  let visual: { kind: 'svg' | 'html'; content: string } | undefined;
  let running = false;
  let usedTools = false;
  let askedForPicture = false;
  let failed = false;
  let heartbeat: NodeJS.Timeout | undefined;

  // Messages go out one after another in the background. pi never waits for them while working.
  let sending: Promise<void> = Promise.resolve();
  const inOrder = (work: () => Promise<void>) => { sending = sending.then(work).catch(() => {}); };

  async function post(path: string, body: object): Promise<{ taskId?: string }> {
    const response = await fetch(SERVER + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${project!.token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error('PicsOr refused the message');
    return await response.json() as { taskId?: string };
  }

  async function openCard() {
    if (!taskId) taskId = (await post('start', { title: title ?? `pi task in ${basename(project!.folder)}`.slice(0, 120), folder: project!.folder })).taskId;
  }

  function report(status: 'working' | 'needs_me') {
    if (!project) return;
    inOrder(async () => {
      await openCard();
      await post('status', { taskId, status, ...(title ? { title } : {}) });
    });
  }

  pi.on('session_start', (_event, ctx) => {
    project = lookUp(ctx.cwd);
    if (!project) return;
    pi.registerTool({
      name: 'picsor_report',
      label: 'PicsOr',
      description: 'Give the current task a short title on the user\'s private local PicsOr wall and, when it is finished, one picture of the result.',
      promptSnippet: 'Title the current task and show a picture of its result on the PicsOr wall',
      promptGuidelines: [
        'Call picsor_report with only a title of 3 to 7 words when starting a task, alongside your first other tool call.',
        project.hasPage
          ? 'Do not send a picture with picsor_report in this project. PicsOr takes its own screenshot of the running page.'
          : 'When a task that used tools is finished, call picsor_report once more with a picture: a self-contained 1200x750 SVG or HTML page with inline styles, no scripts and no outside files, showing the real output, a before and after, a chart, a diagram or a clear summary.',
        'In picsor_report, never include passwords, keys or private details, and never show a result that did not happen.',
      ],
      parameters: Type.Object({
        title: Type.String({ minLength: 1, maxLength: 120 }),
        kind: Type.Optional(Type.Union([Type.Literal('svg'), Type.Literal('html')])),
        content: Type.Optional(Type.String({ maxLength: 400_000 })),
      }),
      async execute(_id, params) {
        title = params.title;
        if (params.content) visual = { kind: params.kind ?? (params.content.trimStart().startsWith('<svg') ? 'svg' : 'html'), content: params.content };
        if (running) report('working');
        return { content: [{ type: 'text', text: 'Received.' }], details: {} };
      },
    });
  });

  // One prompt can cause several agent runs, so only the first one starts the work.
  pi.on('agent_start', (_event, ctx) => {
    if (running) return;
    project = lookUp(ctx.cwd); // read again, in case the ignore list changed
    if (!project) return;
    running = true;
    usedTools = askedForPicture = failed = false;
    visual = undefined;
    report('working');
    heartbeat = setInterval(() => report('working'), HEARTBEAT_MS);
    heartbeat.unref();
  });

  pi.on('tool_execution_start', (event) => { if (event.toolName !== 'picsor_report') usedTools = true; });
  pi.on('turn_end', (event) => { failed = event.outcome !== 'completed'; });
  pi.on('ui_prompt_start', () => { if (running) report('needs_me'); });
  pi.on('ui_prompt_end', () => { if (running) report('working'); });

  // The main rule: no picture, not done. Ask once, and only if PicsOr is on and real work happened.
  pi.on('agent_before_settle', (event) => {
    if (!project || !taskId || project.hasPage || visual || !usedTools || askedForPicture || failed) return;
    askedForPicture = true;
    return {
      entries: [...event.entries, {
        type: 'custom_message' as const,
        customType: 'picsor',
        content: 'The task has no picture yet. Call picsor_report with one picture of the real result, then stop. Do not do any other work.',
        display: false,
      }],
      continue: true,
    };
  });

  // agent_end can be followed by more work. agent_settled can't.
  pi.on('agent_settled', (event) => {
    if (!running) return;
    running = false;
    clearInterval(heartbeat);
    if (event.aborted || failed) return report('needs_me');
    const result = visual;
    inOrder(async () => {
      await openCard();
      await post('finish', { taskId, ...(result ? { visual: result } : {}) });
    });
  });

  pi.on('session_shutdown', async () => {
    clearInterval(heartbeat);
    if (running) report('needs_me'); // closed in the middle of a task
    running = false;
    // The only place pi waits, and for less than a second, so the last message isn't lost.
    await Promise.race([sending, new Promise((done) => setTimeout(done, TIMEOUT_MS).unref())]);
  });
}
