import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { SITES, SITES_FOLDER } from './sites.ts';

/**
 * Live demo: one real pi agent per sample site, all working at once, reporting to a real wall.
 * This uses your pi account. "npm run demo" shows saved results without any AI.
 *
 *   npm run demo:live              all five sites
 *   npm run demo:live -- 2         only the first two
 *   npm run demo:live -- 5 --save  also keep the results for "npm run demo"
 *
 * Everything runs on temporary copies. The agents can read and edit files but have no shell.
 */

const count = Math.min(Number(process.argv.slice(2).find((word) => /^\d+$/.test(word)) ?? SITES.length), SITES.length);
const save = process.argv.includes('--save');
const root = realpathSync(mkdtempSync(join(tmpdir(), 'picsor-live-')));
const app = await startApp({ folders: { data: join(root, 'data'), inbox: join(root, 'inbox') }, port: Number(process.env.PICSOR_DEMO_PORT ?? 4748) });

const projects = await Promise.all(SITES.slice(0, count).map(async (site) => {
  const folder = join(root, site.name);
  mkdirSync(folder);
  const file = join(folder, 'index.html');
  copyFileSync(join(SITES_FOLDER, site.name, 'before.html'), file);
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  app.store.registerPage(folder, `http://127.0.0.1:${(server.address() as { port: number }).port}`);
  return { ...site, folder, file, server };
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
    '-p', '--no-session', '--tools', 'read,edit,write,picsor_report',
    '-e', join(import.meta.dirname, '..', 'pi-extension', 'index.ts'), project.prompt,
  ], {
    cwd: project.folder,
    env: { ...process.env, PICSOR_DATA: join(root, 'data'), PICSOR_PORT: String(app.port) },
    stdio: 'ignore',
    shell: false,
  });
  agents.add(agent);
  console.log(`${project.name}: started`);
  agent.on('error', () => { console.log(`${project.name}: could not start pi`); done(); });
  agent.on('close', (code) => {
    agents.delete(agent);
    console.log(`${project.name}: ${code === 0 ? 'finished' : `stopped (${code})`}`);
    if (save && code === 0) copyFileSync(project.file, join(SITES_FOLDER, project.name, 'after.html'));
    done();
  });
})));
console.log('All agents have finished. The wall stays open until you press Ctrl+C.');
