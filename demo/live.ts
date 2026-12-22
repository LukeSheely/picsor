import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { serveSite } from './serve.ts';
import { SITES, SITES_FOLDER } from './sites.ts';

/**
 * Live demo: one real pi agent per sample site, all working at once, reporting to a real wall.
 * This uses your pi account. "npm run demo" shows saved results without any AI.
 *
 *   npm run demo:live              all five sites
 *   npm run demo:live -- 2         only the first two
 *   npm run demo:live -- 5 --save  also keep the results for "npm run demo"
 *
 * Everything runs on temporary copies. The agents can read and edit files and see
 * screenshots of their own page, but have no shell.
 */

const count = Math.min(Number(process.argv.slice(2).find((word) => /^\d+$/.test(word)) ?? SITES.length), SITES.length);
const save = process.argv.includes('--save');
const root = realpathSync(mkdtempSync(join(tmpdir(), 'picsor-live-')));
const app = await startApp({ folders: { data: join(root, 'data'), inbox: join(root, 'inbox') }, port: Number(process.env.PICSOR_DEMO_PORT ?? 4748) });

const projects = await Promise.all(SITES.slice(0, count).map(async (site) => {
  const folder = join(root, site.name);
  cpSync(join(SITES_FOLDER, site.name, 'before'), folder, { recursive: true });
  const server = await serveSite(folder);
  app.store.registerPage(folder, server.address);
  return { ...site, folder, server };
}));

const showLink = () => console.log(`Open within 60 seconds: ${app.loginLink()}`);
showLink();
console.log('Press Enter for a new link, or Ctrl+C to stop and delete everything.');
process.stdin.on('data', showLink);

const agents = new Set<ReturnType<typeof spawn>>();
async function stop() {
  for (const agent of agents) agent.kill();
  for (const project of projects) project.server.close();
  await app.close();
  rmSync(root, { recursive: true, force: true });
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

await Promise.all(projects.map((project) => new Promise<void>((done) => {
  const agent = spawn('pi', [
    '-p', '--no-session', '--tools', 'read,edit,write,preview,picsor_report',
    '-e', join(import.meta.dirname, '..', 'pi-extension', 'index.ts'), '-e', join(import.meta.dirname, 'preview.ts'), project.prompt,
  ], {
    cwd: project.folder,
    env: { ...process.env, PICSOR_DATA: join(root, 'data'), PICSOR_PORT: String(app.port), PICSOR_PREVIEW: project.server.address },
    stdio: 'ignore',
    shell: false,
  });
  agents.add(agent);
  console.log(`${project.name}: started`);
  agent.on('error', () => { console.log(`${project.name}: could not start pi`); done(); });
  agent.on('close', (code) => {
    agents.delete(agent);
    console.log(`${project.name}: ${code === 0 ? 'finished' : `stopped (${code})`}`);
    if (save && code === 0) cpSync(project.folder, join(SITES_FOLDER, project.name, 'after'), { recursive: true });
    done();
  });
})));
console.log('All agents have finished. The wall stays open until you press Ctrl+C.');
