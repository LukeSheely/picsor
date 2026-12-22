import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium, type Locator, type Page } from 'playwright';

/**
 * Records recordings/live-demo.mp4: agents building the sample sites, then each site being used.
 * Needs ffmpeg.
 *
 *   node demo/record.ts              five real pi agents (uses your pi account)
 *   node demo/record.ts --rehearse   the saved sites and no AI
 *
 * Only the wait for the agents and one replay are sped up, and the captions say so.
 */

const rehearse = process.argv.includes('--rehearse');
const WIDTH = 1920;
const WALL = 980;
const CAPTION = 100;
const WAIT_LENGTH = 14; // seconds the wait takes up in the video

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
const agentsStarted = Date.now() / 1000;
const link = await new Promise<string>((done, fail) => {
  createInterface({ input: demo.stdout }).on('line', (line) => {
    const found = /http:\S+/.exec(line)?.[0];
    if (found) done(found);
    else console.log(line);
  });
  demo.on('exit', () => fail(new Error('The demo stopped early')));
});

const browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] }); // 3D on the graphics chip
const context = await browser.newContext({ viewport: { width: 1640, height: 837 }, deviceScaleFactor: WIDTH / 1640 });
// The sites get a slightly smaller window, so they fill the frame.
const siteContext = await browser.newContext({ viewport: { width: 1470, height: 750 }, deviceScaleFactor: WIDTH / 1470 });

// Headless browsers have no visible pointer, so draw one that follows the real mouse position.
for (const each of [context, siteContext]) await each.addInitScript(() => {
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
    Object.assign(svg.style, { position: 'fixed', left: '-50px', top: '0', overflow: 'visible', pointerEvents: 'none', zIndex: '9999' });
    addEventListener('mousemove', (event) => { svg.style.left = `${event.clientX}px`; svg.style.top = `${event.clientY}px`; }, true);
    const layer = () => document.querySelector('dialog[open]') ?? document.documentElement;
    layer().append(svg);
    setInterval(() => { if (svg.parentNode !== layer()) layer().append(svg); }, 30);
  });
});

// Keep a copy of whatever a page plays, for the video's sound.
await siteContext.addInitScript(() => {
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
  let started = false;
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    if (args[0] instanceof AudioDestinationNode && !started) {
      started = true;
      const copy = (this.context as AudioContext).createMediaStreamDestination();
      connect.call(this, copy);
      const recorder = new MediaRecorder(copy.stream, { audioBitsPerSecond: 192_000 });
      const parts: Blob[] = [];
      recorder.ondataavailable = (event) => parts.push(event.data);
      recorder.onstart = () => { Object.assign(window, { soundStart: Date.now() / 1000 }); };
      recorder.start();
      Object.assign(window, {
        takeSound: () => new Promise<string>((done) => {
          recorder.onstop = () => {
            const reader = new FileReader();
            reader.onload = () => done((reader.result as string).split(',')[1]!);
            reader.readAsDataURL(new Blob(parts));
          };
          recorder.stop();
        }),
      });
    }
    return connect.apply(this, args);
  } as typeof AudioNode.prototype.connect;
});

// The video is a list of shots. Each has its own frames, captions and speed.
interface Shot { from: number; to: number; speed: number; frames: { file: string; time: number }[]; captions: { text: string; time: number }[] }
const shots: Shot[] = [];
const now = () => Date.now() / 1000;
let frameCount = 0;

/** Film one page while something happens on it. Chrome sends a frame each time the page changes. */
async function film(page: Page, caption: string, action: (say: (text: string) => void) => Promise<void>, length?: number, speed = 1) {
  await page.bringToFront();
  const shot: Shot = { from: now(), to: 0, speed, frames: [], captions: [{ text: caption, time: 0 }] };
  const cdp = await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(work, `${String(frameCount++).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    shot.frames.push({ file, time: metadata.timestamp! });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: WIDTH, maxHeight: WALL });
  await action((text) => shot.captions.push({ text, time: now() }));
  shot.to = now();
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  shot.from = shot.frames[0]!.time;
  if (length) shot.speed = Math.max(1, (shot.to - shot.from) / length);
  shots.push(shot);
}

const pause = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));
let pointer = { x: 830, y: 500 };
async function moveTo(page: Page, x: number, y: number, seconds = 0.7) {
  const from = pointer;
  const start = now();
  for (let part = 0; part < 1;) {
    part = Math.min(1, (now() - start) / seconds);
    const eased = (1 - Math.cos(part * Math.PI)) / 2;
    await page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
    await pause(0.012);
  }
  pointer = { x, y };
}
async function drag(page: Page, from: [number, number], to: [number, number], seconds: number) {
  await moveTo(page, ...from);
  await page.mouse.down();
  await moveTo(page, ...to, seconds);
  await page.mouse.up();
}
async function click(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await pause(0.2);
  await page.mouse.down();
  await page.mouse.up();
}
/** For controls an agent may have built differently: use it if it's there, skip it if not. */
async function clickIfThere(page: Page, target: Locator) {
  if (await target.count() > 0 && await target.first().isVisible()) await click(page, target.first());
}
async function middleOf(target: Locator): Promise<[number, number, number, number]> {
  const box = (await target.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2, box.width, box.height];
}

// 1. The agents work.
const wall = await context.newPage();
await wall.goto(link);
await wall.locator('nav.filters').waitFor();
if (!rehearse) {
  await film(wall, 'Five real pi agents, each turning a plain page into a working website', async () => {
    await wall.getByRole('button', { name: 'All 5' }).waitFor();
    await pause(7);
  });
  const waiting = 'WAIT';
  await film(wall, waiting, async () => { await wall.getByRole('button', { name: 'Done 5' }).waitFor({ timeout: 60 * 60_000 }); }, WAIT_LENGTH);
  const shot = shots.at(-1)!;
  const minutes = Math.round((shot.to - agentsStarted) / 60);
  shot.captions[0]!.text = `The agents worked for about ${minutes} minutes. This part is sped up ${Math.round(shot.speed)} times.`;
}

// 2. The results on the wall.
const card = (name: string) => wall.locator('article', { hasText: name });
await film(wall, rehearse ? 'Five websites built by real pi agents' : 'All five are done, each with a real screenshot', async (say) => {
  await pause(3);
  say('Drag to compare before and after');
  for (const name of ['mount-baker', 'star-map']) {
    const [x, y, width] = await middleOf(card(name).locator('.compare'));
    const left = x - width / 2;
    await moveTo(wall, left + width * 0.22, y);
    await wall.mouse.down();
    await moveTo(wall, left + width * 0.95, y, 1);
    await pause(0.3);
    await moveTo(wall, left + width * 0.02, y, 1.3);
    await wall.mouse.up();
    await pause(0.4);
  }
  say('Every site really works, so let’s use them');
  const [x, y] = await middleOf(card('quake-globe').getByRole('link', { name: 'Open page' }));
  await moveTo(wall, x, y);
  await pause(0.6);
});

async function useSite(name: string, caption: string, action: (page: Page) => Promise<void>) {
  const page = await siteContext.newPage();
  await page.goto((await card(name).getByRole('link', { name: 'Open page' }).getAttribute('href'))!);
  pointer = { x: 1100, y: 560 };
  await pause(0.3);
  await film(page, caption, () => action(page));
  return page;
}
const biggestCanvas = async (page: Page) => {
  let best: [number, number, number, number] = [820, 420, 0, 0];
  for (const canvas of await page.locator('canvas').all()) {
    const found = await canvas.boundingBox();
    if (found && found.width * found.height > best[2] * best[3]) best = await middleOf(canvas);
  }
  return best;
};

// 3. The sites. Their briefs promise dragging, the Space key and these controls.
await (await useSite('quake-globe', 'Real USGS data: a month of earthquakes on a 3D globe', async (page) => {
  const [x, y] = await biggestCanvas(page);
  await pause(0.8);
  await drag(page, [x + 170, y], [x - 170, y + 30], 1.1);
  await pause(1.3);
  await clickIfThere(page, page.getByRole('button', { name: /Hokkaido/ }));
  await pause(1.8);
  await click(page, page.getByRole('button', { name: /play/i }).first());
  await pause(6.5);
})).close();

await (await useSite('mount-baker', 'Real elevation data: Mount Baker in 3D, with the sun moving from dawn to dusk', async (page) => {
  const [x, y] = await biggestCanvas(page);
  await pause(0.8);
  await drag(page, [x + 190, y + 60], [x - 190, y + 20], 2.2);
  await pause(0.4);
  const [sunX, sunY, width] = await middleOf(page.locator('input[type=range]').first());
  await drag(page, [sunX + width * 0.2, sunY], [sunX - width * 0.44, sunY], 1.8);
  await moveTo(page, sunX - width * 0.44, sunY, 0.1);
  await page.mouse.down();
  await moveTo(page, sunX + width * 0.46, sunY, 3);
  await page.mouse.up();
  await pause(0.6);
})).close();

await (await useSite('star-map', 'Real star positions: the sky turning through one night', async (page) => {
  const [x, y] = await biggestCanvas(page);
  await pause(0.8);
  await page.locator('body').press('Space');
  await pause(4.5);
  await page.locator('body').press('Space');
  await moveTo(page, x - 90, y + 90, 0.9);
  await pause(0.5);
  await moveTo(page, x + 130, y - 40, 1.4);
  await pause(0.9);
})).close();

const warming = await useSite('warming-record', 'Real NASA data: every month of global temperature since 1880', async () => { await pause(1.8); });
await film(warming, 'Replaying 1880 to today, sped up 3 times', async () => {
  const play = warming.getByRole('button', { name: /play/i }).first();
  await play.click();
  await pause(1);
  await play.waitFor({ timeout: 60_000 }); // the button says Pause until the replay ends
}, undefined, 3);
await film(warming, 'The same record as a line chart', async () => {
  await clickIfThere(warming, warming.getByRole('button', { name: /line/i }));
  await pause(2.6);
});
await warming.close();

let sound: { data: Buffer; start: number; shot: Shot } | undefined;
const drums = await useSite('drum-machine', 'Sound on: a playable drum machine, with every sound made in the browser', async (page) => {
  await pause(0.6);
  await page.locator('body').press('Space');
  await pause(4.2);
  await clickIfThere(page, page.getByRole('button', { name: /^(0?3|pattern 3)\b/i }));
  await pause(4.2);
  await clickIfThere(page, page.getByRole('button', { name: /^(0?4|pattern 4)\b/i }));
  await pause(4.4);
  await page.locator('body').press('Space');
  await pause(0.7);
});
const recorded = await drums.evaluate(async () => {
  const page = window as unknown as { takeSound?: () => Promise<string>; soundStart: number };
  return page.takeSound ? { data: await page.takeSound(), start: page.soundStart } : undefined;
});
if (recorded) sound = { data: Buffer.from(recorded.data, 'base64'), start: recorded.start, shot: shots.at(-1)! };
await drums.close();

// 4. The day's work.
await film(wall, 'Finished today shows the day’s work in order', async (say) => {
  await click(wall, wall.getByRole('button', { name: 'Finished today' }));
  await pause(1);
  await wall.locator('.recap ol').evaluate(async (element) => {
    element.style.scrollSnapType = 'none';
    const distance = element.scrollWidth - element.clientWidth;
    const begin = performance.now();
    for (let part = 0; part < 1;) {
      part = Math.min(1, (performance.now() - begin) / 5000);
      element.scrollLeft = distance * (1 - Math.cos(part * Math.PI)) / 2;
      await new Promise(requestAnimationFrame);
    }
  });
  await pause(0.5);
  say('No picture, not done.');
  await click(wall, wall.getByRole('button', { name: 'Wall', exact: true }));
  await pause(3.5);
});
demo.removeAllListeners('exit');
demo.kill('SIGINT');

// 5. Put the shots together.
const list: string[] = [];
const captions: { text: string; from: number; to: number }[] = [];
let clock = 0;
let soundAt = 0;
for (const shot of shots) {
  const at = (time: number) => clock + (Math.min(Math.max(time, shot.from), shot.to) - shot.from) / shot.speed;
  shot.frames.forEach(({ file, time }, index) => {
    const length = at(shot.frames[index + 1]?.time ?? shot.to) - at(time);
    if (length > 0) list.push(`file '${file}'\nduration ${length.toFixed(4)}`);
  });
  shot.captions.forEach(({ text, time }, index) => captions.push({ text, from: at(time), to: at(shot.captions[index + 1]?.time ?? shot.to) }));
  if (sound?.shot === shot) soundAt = at(sound.start);
  clock = at(shot.to);
}
writeFileSync(join(work, 'frames.txt'), `${list.join('\n')}\nfile '${shots.at(-1)!.frames.at(-1)!.file}'\n`);

const bar = await browser.newPage({ viewport: { width: WIDTH, height: CAPTION } });
for (const [index, { text }] of captions.entries()) {
  await bar.setContent('<body style="margin:0;height:100px;display:grid;place-items:center;background:#1c1e21;color:#fff;font:500 34px system-ui,sans-serif"></body>');
  await bar.locator('body').evaluate((body, words) => { body.textContent = words; }, text);
  await bar.screenshot({ path: join(work, `caption-${index}.png`) });
}
await browser.close();

const overlays = captions.map(({ from, to }, index) =>
  `[v${index}][${index + 1}:v]overlay=0:${WALL}:enable='gte(t,${from.toFixed(3)})*lt(t,${to.toFixed(3)})'[v${index + 1}]`);
const soundInput = captions.length + 1;
if (sound) writeFileSync(join(work, 'sound.webm'), sound.data);
// Two passes. Frames can differ in size by a pixel, and a change of size would drop the captions.
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'frames.txt'),
  '-vf', `fps=30,scale=${WIDTH}:${WALL},pad=${WIDTH}:${WALL + CAPTION}:0:0:0x1c1e21`, '-c:v', 'libx264', '-crf', '8', '-preset', 'veryfast', join(work, 'plain.mp4'),
], { stdio: 'inherit' });
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-i', join(work, 'plain.mp4'),
  ...captions.flatMap((_, index) => ['-i', join(work, `caption-${index}.png`)]),
  ...(sound ? ['-i', join(work, 'sound.webm')] : []),
  '-filter_complex', [
    '[0:v]null[v0]',
    ...overlays,
    ...(sound ? [`[${soundInput}:a]adelay=${Math.round(soundAt * 1000)}:all=1,alimiter=limit=0.85:level=false,apad[sound]`] : []),
  ].join(';'),
  '-map', `[v${captions.length}]`, ...(sound ? ['-map', '[sound]', '-c:a', 'aac', '-b:a', '192k'] : []),
  '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', clock.toFixed(2), output,
], { stdio: 'inherit' });
rmSync(work, { recursive: true, force: true });
console.log(`Saved ${output} (${Math.round(clock)} seconds${sound ? ', with drum machine sound' : ''})`);
process.exit(0);
