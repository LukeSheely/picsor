import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from './app.ts';
import { addSampleTasks } from '../demo/samples.ts';
import { defaultFolders } from './paths.ts';

const demo = process.argv.includes('--demo');

// Demo mode uses its own temporary folder and port, and never touches real data.
const temporary = demo ? mkdtempSync(join(tmpdir(), 'picsor-demo-')) : undefined;
const folders = temporary ? { data: join(temporary, 'data'), inbox: join(temporary, 'inbox') } : defaultFolders();

const app = await startApp({ folders, port: demo ? Number(process.env.PICSOR_DEMO_PORT ?? 4748) : 4747, demo }).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error('PicsOr is already running.');
  process.exit(1);
});

let stopSites = () => {};
if (demo) {
  console.log('Making sample pictures...');
  stopSites = await addSampleTasks(app.store, app.renderer);
}

const showLink = () => console.log(`Open within 60 seconds: ${app.loginLink()}`);
showLink();
if (process.stdin.isTTY) {
  console.log('Press Enter for a new link, or Ctrl+C to stop.');
  process.stdin.on('data', showLink);
}

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  stopSites();
  await app.close();
  if (temporary) rmSync(temporary, { recursive: true, force: true });
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
