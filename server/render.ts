import { createServer, type Server } from 'node:net';
import { chromium, type Browser } from 'playwright';
import type { ImageType } from './inbox.ts';

export const VISUAL_SIZE = { width: 1200, height: 750 };
const TIME_LIMIT_MS = 8_000;
const MAX_IMAGE_SIDE = 6_000;
const MAX_WAITING = 20;

// This address is never contacted. Playwright answers for it below.
const PAGE = 'http://visual.invalid/';

type Job = { kind: 'svg' | 'html'; content: string } | { kind: 'image'; bytes: Buffer; type: ImageType };

/**
 * Turns untrusted SVG, HTML and image files into clean PNGs, in a fresh browser each time.
 *
 * Four separate locks:
 *   1. JavaScript is off.
 *   2. A content policy allows only inline styles and embedded (data:) images and fonts.
 *   3. Every request except the page itself is cancelled.
 *   4. The browser's only route out is a local proxy that hangs up on everyone.
 */
export class Renderer {
  /** connections that got past the first three locks; should always be 0 */
  escaped = 0;
  #proxy: Server | undefined;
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
    const browser = (this.#browser = await chromium.launch({
      chromiumSandbox: true, // Playwright turns Chromium's own sandbox off unless asked
      proxy: { server: `http://127.0.0.1:${await this.#proxyPort()}` },
      args: ['--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
      timeout: 15_000,
    }));
    let timer: NodeJS.Timeout | undefined;
    const timeLimit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Picture took too long')), TIME_LIMIT_MS);
    });
    try {
      return await Promise.race([this.#draw(browser, job), timeLimit]);
    } finally {
      clearTimeout(timer);
      await browser.close();
      this.#browser = undefined;
    }
  }

  async #draw(browser: Browser, job: Job): Promise<Buffer> {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      acceptDownloads: false,
      viewport: VISUAL_SIZE,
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

  async #proxyPort(): Promise<number> {
    if (!this.#proxy) {
      const proxy = createServer((socket) => {
        this.escaped += 1;
        socket.on('error', () => {});
        socket.destroy();
      });
      await new Promise<void>((done, fail) => proxy.once('error', fail).listen(0, '127.0.0.1', done));
      proxy.unref();
      this.#proxy = proxy;
    }
    const address = this.#proxy.address();
    if (!address || typeof address === 'string') throw new Error('Proxy is not running');
    return address.port;
  }

  async close() {
    await this.#browser?.close();
    this.#proxy?.close();
  }
}

function toHtml(job: Job): string {
  if (job.kind === 'html') return job.content;
  const style = '<!doctype html><style>html,body{margin:0;background:#fff}img{display:block}';
  if (job.kind === 'image') return `${style}</style><img src="data:${job.type};base64,${job.bytes.toString('base64')}">`;
  // An SVG loaded as an image can't run scripts or fetch anything, by the browser's own rules.
  const svg = Buffer.from(job.content).toString('base64');
  return `${style}img{width:100vw;height:100vh;object-fit:contain}</style><img src="data:image/svg+xml;base64,${svg}">`;
}
