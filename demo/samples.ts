import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import type { Renderer } from '../server/render.ts';
import type { Store } from '../server/store.ts';
import type { Reported, Tool } from '../shared/types.ts';
import { SITES, SITES_FOLDER } from './sites.ts';

/**
 * Made-up tasks for "npm run demo". No AI runs. The sample sites are real pages that pi agents
 * redesigned with "npm run demo:live", photographed here the same way as in a real task.
 */

const page = (css: string, body: string) =>
  `<!doctype html><style>*{box-sizing:border-box;margin:0}body{font:18px system-ui,sans-serif;height:750px;overflow:hidden}${css}</style>${body}`;

const chart = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" font-family="system-ui,sans-serif"><rect width="1200" height="750" fill="#fff"/><text x="70" y="90" font-size="34" font-weight="600" fill="#17202a">Page load time by release</text><text x="70" y="126" font-size="20" fill="#667">Seconds, lower is better</text>${
  [4.1, 3.8, 3.9, 2.6, 1.9, 1.2].map((value, i) =>
    `<rect x="${90 + i * 180}" y="${640 - value * 110}" width="110" height="${value * 110}" rx="4" fill="${i > 2 ? '#1f7a5c' : '#b9c4cc'}"/><text x="${145 + i * 180}" y="${625 - value * 110}" text-anchor="middle" font-size="24" fill="#17202a">${value}</text><text x="${145 + i * 180}" y="680" text-anchor="middle" font-size="20" fill="#667">v1.${i}</text>`).join('')
}<path d="M70 640H1130" stroke="#ccd3d8" stroke-width="2"/></svg>`;

const box = (x: number, y: number, name: string, fill: string) =>
  `<rect x="${x}" y="${y}" width="240" height="100" rx="8" fill="${fill}"/><text x="${x + 120}" y="${y + 59}" text-anchor="middle" font-size="24" fill="#fff">${name}</text>`;
const diagram = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" font-family="system-ui,sans-serif"><rect width="1200" height="750" fill="#f4f6fa"/><g stroke="#7b8794" stroke-width="4" fill="none"><path d="M320 375H480M720 375H800V200H880M800 375V550H880"/></g>${box(80, 325, 'Order form', '#34506b')}${box(480, 325, 'Order queue', '#2f6f8f')}${box(880, 150, 'Stock check', '#3b8276')}${box(880, 500, 'Email receipt', '#3b8276')}</svg>`;

const summary = page(
  'body{background:#fff;color:#1d2733;padding:64px 84px}h1{font-size:38px;margin-bottom:34px}td{padding:20px 0;border-top:1px solid #dde3e8;font-size:23px;vertical-align:top}td:first-child{width:250px;font-weight:600}table{width:100%;border-collapse:collapse}',
  '<h1>Three-day Lisbon plan</h1><table><tr><td>Friday<td>Alfama walk, tram 28, dinner near the river<tr><td>Saturday<td>Belém Tower, tile museum, sunset viewpoint<tr><td>Sunday<td>Train to Sintra, back by 6 pm<tr><td>Budget<td>€410 for two, not including flights<tr><td>Still to book<td>Tile museum tickets</table>',
);

// Work with nothing to photograph: the AI draws a summary of the result instead.
const check = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="13" fill="#1f883d"/><path d="M${x - 6} ${y}l4 4 8-8" stroke="#fff" stroke-width="2.6" fill="none"/>`;
const job = (x: number, y: number, name: string, time: string) =>
  `<rect x="${x}" y="${y}" width="270" height="62" rx="6" fill="#fff" stroke="#c9d1d9" stroke-width="1.5"/>${check(x + 30, y + 31)}<text x="${x + 54}" y="${y + 38}" font-size="20" fill="#1f2328">${name}</text><text x="${x + 252}" y="${y + 38}" font-size="18" fill="#59636e" text-anchor="end">${time}</text>`;
const workflow = page(
  'body{background:#fff;color:#1f2328;padding:44px 56px}h1{font-size:34px;font-weight:600;display:flex;align-items:center;gap:16px}.m{color:#59636e;font-size:20px;margin:8px 0 28px 48px}.g{display:block;background:#f6f8fa;border:1px solid #d1d9e0;border-radius:8px}.b{display:grid;grid-template-columns:1fr 1fr;gap:44px;margin-top:28px}h2{font-size:20px;margin-bottom:10px}pre{font:17px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#1f2328}pre b{color:#0550ae;font-weight:400}td{font-size:19px;padding:7px 0;border-top:1px solid #d1d9e0}td:last-child{text-align:right;color:#59636e}table{width:100%;border-collapse:collapse}',
  `<h1><svg width="32" height="32" viewBox="0 0 26 26">${check(13, 13)}</svg>Tests passed on every Node version</h1>
  <p class=m>weather-api, workflow ci.yml, finished in 1 min 42 s</p>
  <svg class=g width="1088" height="276" viewBox="0 0 1088 276" font-family="system-ui,sans-serif"><g stroke="#8c959f" stroke-width="2" fill="none"><path d="M306 138H409M357 138V56H409M357 138V220H409M679 56H731V220H679M679 138H782"/></g>
    ${job(36, 107, 'Lint', '14 s')}${job(409, 25, 'Test, Node 22', '58 s')}${job(409, 107, 'Test, Node 24', '62 s')}${job(409, 189, 'Test, Node 26', '68 s')}${job(782, 107, 'Build', '20 s')}</svg>
  <div class=b><div><h2>When it runs</h2><pre><b>on</b>:
  <b>push</b>:
  <b>pull_request</b>:
    <b>branches</b>: [main]</pre></div>
  <div><h2>Results</h2><table><tr><td>Tests<td>46 passed, 0 failed<tr><td>Lint<td>0 problems<tr><td>Build<td>Created</table></div></div>`,
);

interface Sample {
  tool: Tool;
  title: string;
  folder?: string;
  site?: { name: string; before: boolean; after: boolean };
  drawing?: { kind: 'html' | 'svg'; content: string };
  startedMinutesAgo: number;
  now: Reported;
  reportedMinutesAgo: number;
}

const siteTask = (name: string, startedMinutesAgo: number, reportedMinutesAgo: number, now: Reported = 'finished'): Sample => ({
  tool: 'pi', title: SITES.find((site) => site.name === name)!.title, folder: `/sample/${name}`,
  site: { name, before: true, after: now === 'finished' }, startedMinutesAgo, now, reportedMinutesAgo,
});

const SAMPLES: Sample[] = [
  { tool: 'chatgpt', title: 'Convert old notes to Markdown', startedMinutesAgo: 95, now: 'working', reportedMinutesAgo: 80 },
  { tool: 'pi', title: 'Rename settings files', folder: '/sample/garden-planner', startedMinutesAgo: 66, now: 'finished', reportedMinutesAgo: 61 },
  { tool: 'claude', title: 'Plan a weekend in Lisbon', drawing: { kind: 'html', content: summary }, startedMinutesAgo: 58, now: 'finished', reportedMinutesAgo: 52 },
  { tool: 'chatgpt', title: 'Compare load times by release', drawing: { kind: 'svg', content: chart }, startedMinutesAgo: 47, now: 'finished', reportedMinutesAgo: 41 },
  { tool: 'claude', title: 'Explain the order flow', drawing: { kind: 'svg', content: diagram }, startedMinutesAgo: 36, now: 'needs_me', reportedMinutesAgo: 24 },
  siteTask('trail-notes', 25, 17),
  siteTask('field-day', 22, 13),
  { tool: 'pi', title: 'Run tests on every push', folder: '/sample/weather-api', drawing: { kind: 'html', content: workflow }, startedMinutesAgo: 20, now: 'finished', reportedMinutesAgo: 11 },
  siteTask('ember-coffee', 18, 9),
  { tool: 'pi', title: 'Choose a date format', folder: '/sample/budget-helper', startedMinutesAgo: 15, now: 'needs_me', reportedMinutesAgo: 6 },
  siteTask('night-sky', 12, 4),
  siteTask('plant-ledger', 3, 0, 'working'),
];

export async function addSampleTasks(store: Store, renderer: Renderer) {
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(readFileSync(join(SITES_FOLDER, `${request.url!.slice(1)}.html`)));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const photograph = (page: string) =>
    renderer.render({ kind: 'page', address: `http://127.0.0.1:${(server.address() as { port: number }).port}/${page}` });

  const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;
  for (const { tool, title, folder, site, drawing, startedMinutesAgo, now, reportedMinutesAgo } of SAMPLES) {
    const id = store.startTask(tool, title, folder, minutesAgo(startedMinutesAgo));
    if (site?.before) store.addPicture(id, 'captured', await photograph(`${site.name}/before`), { before: true });
    if (site?.after) store.addPicture(id, 'captured', await photograph(`${site.name}/after`));
    if (drawing) store.addPicture(id, 'made_by_ai', await renderer.render(drawing));
    store.report(tool, id, now, minutesAgo(reportedMinutesAgo));
  }
  server.close();
}
