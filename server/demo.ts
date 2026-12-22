import type { Label, Reported, Tool } from '../shared/types.ts';
import type { Renderer } from './render.ts';
import type { Store } from './store.ts';

/** Made-up tasks for demos, tests and the README. Nothing here is real. */

const page = (css: string, body: string) =>
  `<!doctype html><style>*{box-sizing:border-box;margin:0}body{font:18px system-ui,sans-serif;height:750px;overflow:hidden}${css}</style>${body}`;

const recipes = (after: boolean) => page(
  after
    ? 'body{background:#fbf7f0;color:#2b2118;padding:44px 56px}h1{font:600 40px Georgia,serif}input{float:right;width:320px;padding:12px 16px;border:1px solid #d9cdbb;border-radius:8px;font:inherit;background:#fff}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:36px}.c{background:#fff;border:1px solid #eadfce;border-radius:10px;overflow:hidden}.p{height:190px}.t{padding:16px 18px;font-weight:600}.t small{display:block;color:#8a7a66;font-weight:400;margin-top:4px}'
    : 'body{padding:40px;font-family:Times,serif}li{margin:14px 0;color:#00c;text-decoration:underline}',
  after
    ? `<input value="Search 48 recipes"><h1>Recipe Box</h1><div class=g>${[
        ['Lemon pasta', '25 min', '#f3c94f,#e79a3c'], ['Tomato soup', '40 min', '#e4572e,#a72a1e'], ['Green curry', '35 min', '#8fb255,#3f7a4a'],
        ['Blueberry oats', '10 min', '#7b85c9,#3d4583'], ['Flatbread', '50 min', '#dcb98a,#a9763f'], ['Beet salad', '15 min', '#c2477f,#6d2050'],
      ].map(([name, time, colors]) => `<div class=c><div class=p style="background:radial-gradient(circle 74px at 50% 50%,${colors} 98%,#efe6d8)"></div><div class=t>${name}<small>${time}</small></div></div>`).join('')}</div>`
    : '<h1>Recipe Box</h1><ul><li>Lemon pasta<li>Tomato soup<li>Green curry<li>Blueberry oats<li>Flatbread<li>Beet salad</ul>',
);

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

const weather = page(
  'body{background:linear-gradient(#27517d,#6fa3c7);color:#fff;padding:60px 80px}h1{font-size:30px;font-weight:500}.n{font-size:190px;font-weight:200;line-height:1.15}.d{display:grid;grid-template-columns:repeat(5,1fr);gap:18px;margin-top:70px}.d div{background:#ffffff26;border-radius:10px;padding:22px;font-size:20px}.d b{display:block;font-size:38px;font-weight:400;margin-top:12px}',
  '<h1>Harbor City</h1><div class=n>14°</div><p>Cloudy, wind 12 km/h</p><div class=d><div>Mon<b>15°</b></div><div>Tue<b>17°</b></div><div>Wed<b>13°</b></div><div>Thu<b>11°</b></div><div>Fri<b>16°</b></div></div>',
);

interface Sample {
  tool: Tool;
  title: string;
  folder?: string;
  startedMinutesAgo: number;
  now: Reported;
  reportedMinutesAgo: number;
  pictures: { kind: 'html' | 'svg'; content: string; label: Label }[];
}

const SAMPLES: Sample[] = [
  { tool: 'chatgpt', title: 'Convert old notes to Markdown', startedMinutesAgo: 95, now: 'working', reportedMinutesAgo: 80, pictures: [] },
  { tool: 'claude', title: 'Plan a weekend in Lisbon', startedMinutesAgo: 70, now: 'finished', reportedMinutesAgo: 62, pictures: [{ kind: 'html', content: summary, label: 'made_by_ai' }] },
  { tool: 'pi', title: 'Rename settings files', folder: '/sample/garden-planner', startedMinutesAgo: 50, now: 'finished', reportedMinutesAgo: 44, pictures: [] },
  { tool: 'claude', title: 'Explain the order flow', startedMinutesAgo: 40, now: 'finished', reportedMinutesAgo: 33, pictures: [{ kind: 'svg', content: diagram, label: 'made_by_ai' }] },
  { tool: 'chatgpt', title: 'Compare load times across releases', startedMinutesAgo: 30, now: 'finished', reportedMinutesAgo: 21, pictures: [{ kind: 'svg', content: chart, label: 'made_by_ai' }] },
  { tool: 'pi', title: 'Add five-day forecast', folder: '/sample/tiny-weather', startedMinutesAgo: 18, now: 'needs_me', reportedMinutesAgo: 6, pictures: [{ kind: 'html', content: weather, label: 'captured' }] },
  { tool: 'pi', title: 'Fix login form spacing', folder: '/sample/book-club', startedMinutesAgo: 4, now: 'working', reportedMinutesAgo: 1, pictures: [] },
  { tool: 'pi', title: 'Redesign the recipe grid', folder: '/sample/recipe-box', startedMinutesAgo: 16, now: 'finished', reportedMinutesAgo: 0, pictures: [
    { kind: 'html', content: recipes(false), label: 'captured' },
    { kind: 'html', content: recipes(true), label: 'captured' },
  ] },
];

export async function addSampleTasks(store: Store, renderer: Renderer) {
  const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;
  for (const sample of SAMPLES) {
    const id = store.startTask(sample.tool, sample.title, sample.folder, minutesAgo(sample.startedMinutesAgo));
    for (const { kind, content, label } of sample.pictures) {
      store.addPicture(id, label, await renderer.render({ kind, content }));
    }
    store.report(sample.tool, id, sample.now, minutesAgo(sample.reportedMinutesAgo));
  }
}
