import { chromium, type Browser } from 'playwright';
import { openGate, type Gate } from './gate.ts';
import type { ImageType } from './inbox.ts';

export const VISUAL_SIZE = { width: 1200, height: 750 };
const TIME_LIMIT_MS = 8_000;
const MAX_IMAGE_SIDE = 6_000;
const MAX_WAITING = 20;

// This address is never contacted. Playwright answers for it below.
const PAGE = 'http://visual.invalid/';

type Visual = { kind: 'svg' | 'html'; content: string } | { kind: 'image'; bytes: Buffer; type: ImageType };
type Job = Visual | { kind: 'page'; address: string };

/**
 * Makes every picture, in a fresh browser with no saved sign-ins each time.
 *
 * Registered localhost pages run normally, but the gate only lets the browser reach that one address.
 * SVG, HTML and image files sent by AIs are untrusted, so they get four separate locks:
 *   1. JavaScript is off.
 *   2. A content policy allows only inline styles and embedded (data:) images and fonts.
 *   3. Every request except the page itself is cancelled.
 *   4. The browser's only route out is a local gate that refuses everything.
 */
export class Renderer {
  /** requests the gate refused, for the tests; visuals should never get as far as the gate */
  refused = { visuals: 0, pages: 0 };
  #last: Promise<unknown> = Promise.resolve();
  #waiting = 0;
  #browser: Browser | undefined;

  /** Jobs run one at a time, so many visuals arriving together can't open many browsers. */
  render(job: Job): Promise<Buffer> {
    if (this.#waiting >= MAX_WAITING) return Promise.reject(new Error('Too many pictures waiting'));
    this.#waiting += 1;
    const result = this.#last.then(() => this.#run(job)).finally(() => { this.#waiting -= 1; });
    this.#last = result.catch(() => {});
    return result;
  }

  async #run(job: Job): Promise<Buffer> {
    const gate = await openGate(job.kind === 'page' ? job.address : undefined);
    try {
      return await this.#runBehind(gate, job);
    } finally {
      this.refused[job.kind === 'page' ? 'pages' : 'visuals'] += gate.refused();
      gate.close();
    }
  }

  async #runBehind(gate: Gate, job: Job): Promise<Buffer> {
    const browser = (this.#browser = await chromium.launch({
      chromiumSandbox: true, // Playwright turns Chromium's own sandbox off unless asked
      proxy: { server: `http://127.0.0.1:${gate.port}` },
      args: [
        '--proxy-bypass-list=<-loopback>', // send localhost through the gate too
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', // WebRTC would otherwise go around the gate
      ],
      timeout: 15_000,
    }));
    let timer: NodeJS.Timeout | undefined;
    const timeLimit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Picture took too long')), TIME_LIMIT_MS);
    });
    try {
      return await Promise.race([job.kind === 'page' ? this.#photograph(browser, job.address) : this.#draw(browser, job), timeLimit]);
    } finally {
      clearTimeout(timer);
      await browser.close();
      this.#browser = undefined;
    }
  }

  async #photograph(browser: Browser, address: string): Promise<Buffer> {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      acceptDownloads: false,
      viewport: VISUAL_SIZE,
      deviceScaleFactor: 2,
    });
    // A second lock on WebRTC, in case a browser update ignores the setting above.
    await context.addInitScript(() => {
      for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) {
        Object.defineProperty(globalThis, name, { value: undefined, writable: false, configurable: false });
      }
    });
    const page = await context.newPage();
    const response = await page.goto(address, { waitUntil: 'load' });
    await page.waitForLoadState('networkidle', { timeout: 2_000 }).catch(() => {});
    const png = await page.screenshot({ type: 'png', animations: 'disabled' });
    // Checked last, so a page that wanders off while loading is refused too.
    if (!response?.ok() || new URL(page.url()).origin !== new URL(address).origin) throw new Error('Page refused');
    return png;
  }

  async #draw(browser: Browser, job: Visual): Promise<Buffer> {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      acceptDownloads: false,
      viewport: VISUAL_SIZE,
      deviceScaleFactor: job.kind === 'image' ? 1 : 2, // drawings stay sharp when enlarged; images keep their size
    });
    let served = false;
    await context.route('**/*', (route) => {
      if (served || route.request().url() !== PAGE) return route.abort();
      served = true;
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        headers: {
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; sandbox",
        },
        body: toHtml(job),
      });
    });
    const page = await context.newPage();
    await page.goto(PAGE, { waitUntil: 'load' });
    if (job.kind === 'html') return page.screenshot({ type: 'png', animations: 'disabled' });

    // Without this, a damaged file would become a picture of the browser's "broken image" icon.
    const image = page.locator('img');
    if (!(await image.evaluate((element) => (element as HTMLImageElement).naturalWidth > 0))) {
      throw new Error('Not a usable image');
    }
    if (job.kind === 'svg') return page.screenshot({ type: 'png', animations: 'disabled' });

    // Screenshotting the picture at its own size re-encodes it, which leaves all metadata behind.
    const box = await image.boundingBox();
    if (!box || box.width < 2 || box.height < 2 || box.width > MAX_IMAGE_SIDE || box.height > MAX_IMAGE_SIDE) {
      throw new Error('Not a usable image');
    }
    return image.screenshot({ type: 'png' });
  }

  async close() {
    await this.#browser?.close();
  }
}

function toHtml(job: Visual): string {
  if (job.kind === 'html') return job.content;
  const style = '<!doctype html><style>html,body{margin:0;background:#fff}img{display:block}';
  if (job.kind === 'image') return `${style}</style><img src="data:${job.type};base64,${job.bytes.toString('base64')}">`;
  // An SVG loaded as an image can't run scripts or fetch anything, by the browser's own rules.
  const svg = Buffer.from(job.content).toString('base64');
  return `${style}img{width:100vw;height:100vh;object-fit:contain}</style><img src="data:image/svg+xml;base64,${svg}">`;
}
