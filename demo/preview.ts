import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { chromium } from 'playwright';
import { Type } from 'typebox';
import { openGate } from '../server/gate.ts';

/**
 * Gives a demo agent eyes: a tool that opens the agent's own page, uses it, and returns a screenshot
 * with any errors. It can only open the one address the demo gives it, through the same gate PicsOr uses.
 */
export default function preview(pi: ExtensionAPI) {
  const address = process.env.PICSOR_PREVIEW;
  if (!address) return;
  const point = { x: Type.Number(), y: Type.Number() };
  pi.registerTool({
    name: 'preview',
    label: 'Preview',
    description: 'Open your page in a real browser, optionally use it, and see a screenshot plus any JavaScript errors. The page is loaded fresh each time.',
    promptSnippet: 'See a screenshot of your page after optional clicks, drags and key presses',
    parameters: Type.Object({
      width: Type.Optional(Type.Integer({ minimum: 320, maximum: 1600, description: 'Default 1200' })),
      height: Type.Optional(Type.Integer({ minimum: 400, maximum: 1200, description: 'Default 750' })),
      actions: Type.Optional(Type.Array(Type.Union([
        Type.Object({ do: Type.Literal('click'), ...point }),
        Type.Object({ do: Type.Literal('move'), ...point }),
        Type.Object({ do: Type.Literal('drag'), ...point, toX: Type.Number(), toY: Type.Number() }),
        Type.Object({ do: Type.Literal('scroll'), ...point, by: Type.Number() }),
        Type.Object({ do: Type.Literal('press'), key: Type.String({ description: 'Such as Space, ArrowRight or a' }) }),
        Type.Object({ do: Type.Literal('wait'), ms: Type.Integer({ maximum: 5000 }) }),
      ]), { maxItems: 12 })),
    }),
    async execute(_id, { width = 1200, height = 750, actions = [] }) {
      const gate = await openGate(address);
      const browser = await chromium.launch({
        chromiumSandbox: true,
        proxy: { server: `http://127.0.0.1:${gate.port}` },
        args: ['--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
      });
      const problems: string[] = [];
      try {
        const page = await browser.newPage({ viewport: { width, height } });
        page.setDefaultTimeout(10_000);
        page.on('pageerror', (error) => problems.push(error.message));
        page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
        await page.goto(address, { waitUntil: 'load' });
        await page.waitForTimeout(1_000);
        for (const action of actions) {
          if (action.do === 'click') await page.mouse.click(action.x, action.y);
          else if (action.do === 'press') await page.keyboard.press(action.key);
          else if (action.do === 'wait') await page.waitForTimeout(action.ms);
          else {
            await page.mouse.move(action.x, action.y);
            if (action.do === 'scroll') await page.mouse.wheel(0, action.by);
            if (action.do === 'drag') {
              await page.mouse.down();
              await page.mouse.move(action.toX, action.toY, { steps: 12 });
              await page.mouse.up();
            }
          }
          await page.waitForTimeout(150);
        }
        const layout = await page.evaluate(() => `Page is ${document.documentElement.scrollWidth} by ${document.documentElement.scrollHeight} pixels.`);
        const image = await page.screenshot({ type: 'jpeg', quality: 85 });
        const notes = [layout, problems.length ? `Errors: ${problems.slice(0, 8).join(' | ').slice(0, 1500)}` : 'No errors.'];
        return { content: [{ type: 'text' as const, text: notes.join(' ') }, { type: 'image' as const, data: image.toString('base64'), mimeType: 'image/jpeg' }], details: {} };
      } finally {
        await browser.close();
        gate.close();
      }
    },
  });
}
