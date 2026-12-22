import { chromium } from 'playwright';
import { describe, expect, it, onTestFinished } from 'vitest';
import { letIn, sameStatus, testApp } from './helpers.ts';

describe('Safety 4: titles are shown as plain text', () => {
  it('shows HTML and scripts as text in the real dashboard', async () => {
    const app = await testApp({ check: letIn, status: sameStatus });
    const title = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';
    const folder = '/sample/<b onclick=alert(1)>bold<b>';
    expect((await app.send('start', { title, folder })).status).toBe(200);

    const browser = await chromium.launch();
    onTestFinished(() => browser.close());
    const page = await browser.newPage();
    const errors: string[] = [];
    const addresses = new Set<string>();
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', (request) => addresses.add(new URL(request.url()).host));
    await page.goto(`http://${app.dashboardHost}/`);

    await expect.poll(() => page.locator('article h2').textContent()).toBe(title);
    expect(await page.locator('article h2 *').count()).toBe(0);
    expect(await page.locator('article .source *, article .where *').count()).toBe(0);
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
    // The dashboard works under its own strict content policy and contacts only PicsOr.
    expect(errors).toEqual([]);
    expect([...addresses]).toEqual([app.dashboardHost]);
  });
});

describe('dashboard', () => {
  it('says where to find the AI behind each card', async () => {
    const app = await testApp({ check: letIn, status: sameStatus });
    app.store.startTask('pi', 'One', '/Users/sample/projects/recipe-box');
    app.store.startTask('claude', 'Two', undefined);
    app.store.startTask('chatgpt', 'Three', undefined);
    const browser = await chromium.launch();
    onTestFinished(() => browser.close());
    const page = await browser.newPage();
    await page.goto(`http://${app.dashboardHost}/`);
    await expect.poll(() => page.locator('.where').allTextContents()).toEqual([
      'Go to: ChatGPT desktop app', 'Go to: Claude desktop app', 'Go to: terminal in …/projects/recipe-box',
    ]);
    expect(await page.locator('.where').last().getAttribute('title')).toBe('/Users/sample/projects/recipe-box');
  });
});
