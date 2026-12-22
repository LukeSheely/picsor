import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium, type Locator, type Page } from 'playwright';

/**
 * Records the live demo as recordings/live-demo.mp4. Needs ffmpeg, and uses your pi account.
 *
 *   node demo/record.ts              five real pi agents
 *   node demo/record.ts --rehearse   sample data and no AI, to check the recording itself
 *
 * Only the waiting is sped up, and the caption says so.
 */

const rehearse = process.argv.includes('--rehearse');
const WIDTH = 1920;
const WALL = 980;
const CAPTION = 100;
const WAIT_LENGTH = 16; // seconds the wait takes up in the video

const work = mkdtempSync(join(tmpdir(), 'picsor-record-'));
const output = join(import.meta.dirname, '..', 'recordings', rehearse ? 'rehearsal.mp4' : 'live-demo.mp4');
mkdirSync(join(output, '..'), { recursive: true });

const demo = spawn(process.execPath, rehearse ? ['server/main.ts', '--demo'] : ['demo/live.ts', '5'], {
  cwd: join(import.meta.dirname, '..'),
  env: { ...process.env, PICSOR_DEMO_PORT: '4760' },
  stdio: ['pipe', 'pipe', 'ignore'],
});
// If anything below fails, stop the demo too, so no agents are left running.
process.on('exit', () => { demo.kill('SIGINT'); });
const link = await new Promise<string>((done, fail) => {
  createInterface({ input: demo.stdout }).on('line', (line) => {
    const found = /http:\S+/.exec(line)?.[0];
    if (found) done(found);
    else console.log(line);
  });
  demo.on('exit', () => fail(new Error('The demo stopped early')));
});

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1640, height: 837 }, deviceScaleFactor: WIDTH / 1640 }); // four columns, larger text

// Headless browsers have no visible pointer, so draw one that follows the real mouse position.
await page.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    arrow.setAttribute('d', 'M2 2v19l5-4.6 3.2 7.2 3.3-1.5-3.2-7H17z');
    arrow.setAttribute('fill', '#111');
    arrow.setAttribute('stroke', '#fff');
    arrow.setAttribute('stroke-width', '1.6');
    svg.append(arrow);
    svg.setAttribute('width', '26');
    svg.setAttribute('height', '26');
    Object.assign(svg.style, { position: 'fixed', inset: 'auto', left: '-50px', top: '0', margin: '0', padding: '0', border: '0', background: 'none', overflow: 'visible', pointerEvents: 'none', zIndex: '9999' });
    document.documentElement.append(svg);
    addEventListener('mousemove', (event) => { svg.style.left = `${event.clientX}px`; svg.style.top = `${event.clientY}px`; }, true);
    const layer = () => document.querySelector('dialog[open]') ?? document.documentElement;
    setInterval(() => { if (svg.parentNode !== layer()) layer().append(svg); }, 30);
  });
});
await page.goto(link);
await page.locator('nav.filters').waitFor();

// Chrome sends a frame whenever the page changes, with the time it was drawn.
const frames: { file: string; time: number }[] = [];
const cdp = await page.context().newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const file = join(work, `${String(frames.length).padStart(6, '0')}.jpg`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file, time: metadata.timestamp! });
  void cdp.send('Page.screencastFrameAck', { sessionId });
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: WIDTH, maxHeight: WALL });

const now = () => Date.now() / 1000;
const captions: { text: string; time: number }[] = [];
const say = (text: string) => { captions.push({ text, time: now() }); };
const pause = (seconds: number) => page.waitForTimeout(seconds * 1000);

let pointer = { x: 800, y: 470 };
async function moveTo(x: number, y: number, seconds = 0.7) {
  const from = pointer;
  const steps = Math.round(seconds * 40);
  for (let step = 1; step <= steps; step += 1) {
    const eased = (1 - Math.cos((step / steps) * Math.PI)) / 2;
    await page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
    await pause(0.016);
  }
  pointer = { x, y };
}
async function moveToMiddle(target: Locator) {
  const box = (await target.boundingBox())!;
  await moveTo(box.x + box.width / 2, box.y + box.height / 2);
}
async function click(target: Locator) {
  await moveToMiddle(target);
  await pause(0.25);
  await page.mouse.down();
  await page.mouse.up();
}
/** Drag a card's slider across to the old page and back to the new one. */
async function compare(card: Locator) {
  const box = (await card.locator('.compare').boundingBox())!;
  const y = box.y + box.height / 2;
  await moveTo(box.x + box.width * 0.22, y);
  await page.mouse.down();
  await moveTo(box.x + box.width * 0.96, y, 1.2);
  await pause(0.5);
  await moveTo(box.x + box.width * 0.02, y, 1.6);
  await page.mouse.up();
  await pause(0.8);
}

// 1. The agents start.
const start = now();
say(rehearse ? 'Rehearsal with sample data' : 'Five real pi agents, each redesigning its own sample website');
await moveTo(830, 500);
await pause(6);
say('PicsOr took a picture of each page before the work started');
await pause(4);

// 2. The wait.
const waitStart = now();
say('WAIT');
if (rehearse) await pause(20);
else {
  await page.getByRole('button', { name: 'All 5' }).waitFor();
  await page.getByRole('button', { name: 'Done 5' }).waitFor({ timeout: 15 * 60_000 });
}
const waitEnd = now();

// 3. The results.
say(rehearse ? 'Rehearsal with sample data' : 'All five are done, each with a real screenshot of the finished page');
await pause(4);
say('Drag to compare before and after');
const cards = page.locator('article:has(.compare)');
for (const index of [0, 1, 2]) await compare(cards.nth(index));

say('Any picture opens full size');
const chosen = cards.nth(3);
await moveToMiddle(chosen.locator('h2'));
await click(chosen.getByRole('button', { name: 'Enlarge' }));
await pause(3.5);
await click(page.locator('.viewer button'));
await pause(0.4);

say('Finished today shows the day’s work in order');
await click(page.getByRole('button', { name: 'Finished today' }));
await pause(2);
const strip = page.locator('.recap ol');
await strip.evaluate(async (element) => {
  element.style.scrollSnapType = 'none';
  const distance = element.scrollWidth - element.clientWidth;
  const begin = performance.now();
  for (let part = 0; part < 1;) {
    part = Math.min(1, (performance.now() - begin) / 6000);
    element.scrollLeft = distance * (1 - Math.cos(part * Math.PI)) / 2;
    await new Promise(requestAnimationFrame);
  }
});
await pause(1);
say('No picture, not done.');
await click(page.getByRole('button', { name: 'Wall', exact: true }));
await pause(4);
const end = now();

await cdp.send('Page.stopScreencast');
await page.close();
demo.removeAllListeners('exit');
demo.kill('SIGINT');

// Turn real time into video time: the wait is squeezed, and everything else plays at normal speed.
const speed = Math.max(1, (waitEnd - waitStart) / WAIT_LENGTH);
const videoTime = (time: number) => {
  const waited = Math.min(Math.max(time - waitStart, 0), waitEnd - waitStart);
  return time - start - waited + waited / speed;
};

const list = frames.map(({ file, time }, index) => {
  const from = index === 0 ? 0 : Math.max(0, videoTime(time));
  const to = videoTime(frames[index + 1]?.time ?? end);
  return to > from ? `file '${file}'\nduration ${(to - from).toFixed(4)}` : '';
}).filter(Boolean);
writeFileSync(join(work, 'frames.txt'), `${list.join('\n')}\nfile '${frames.at(-1)!.file}'\n`);

const waited = Math.round(waitEnd - waitStart);
const waitText = `Waiting for the agents. This part took ${Math.floor(waited / 60)} min ${waited % 60} s and is sped up ${Math.round(speed)} times`;
const bar = await browser.newPage({ viewport: { width: WIDTH, height: CAPTION } }) as Page;
for (const [index, { text }] of captions.entries()) {
  await bar.setContent('<body style="margin:0;height:100px;display:grid;place-items:center;background:#1c1e21;color:#fff;font:500 34px system-ui,sans-serif"></body>');
  await bar.locator('body').evaluate((body, words) => { body.textContent = words; }, text === 'WAIT' ? waitText : text);
  await bar.screenshot({ path: join(work, `caption-${index}.png`) });
}
await browser.close();

const filters = captions.map(({ time }, index) => {
  const from = index === 0 ? 0 : videoTime(time);
  const to = index === captions.length - 1 ? 9_999 : videoTime(captions[index + 1]!.time);
  return `[v${index}][${index + 1}:v]overlay=0:${WALL}:enable='between(t,${from.toFixed(3)},${to.toFixed(3)})'[v${index + 1}]`;
});
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'frames.txt'),
  ...captions.flatMap((_, index) => ['-i', join(work, `caption-${index}.png`)]),
  '-filter_complex', `[0:v]fps=30,scale=${WIDTH}:${WALL},pad=${WIDTH}:${WALL + CAPTION}:0:0:0x1c1e21[v0];${filters.join(';')}`,
  '-map', `[v${captions.length}]`, '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', videoTime(end).toFixed(2), output,
], { stdio: 'inherit' });
rmSync(work, { recursive: true, force: true });
console.log(`Saved ${output}`);
process.exit(0);
