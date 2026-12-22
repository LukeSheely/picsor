import { linkSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { chromium } from 'playwright';
import { describe, expect, it, onTestFinished } from 'vitest';
import { imageType, readInboxImage } from '../server/inbox.ts';
import { Renderer } from '../server/render.ts';
import { temporaryFolder } from './helpers.ts';

/** Build a small red PNG by hand, with an optional hidden note in its metadata. */
function redPng(note?: string): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.from([0, 0, 0, 20, 0, 0, 0, 10, 8, 2, 0, 0, 0]);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(20).fill(Buffer.from([255, 0, 0])) as Buffer[])]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    ...(note ? [chunk('tEXt', Buffer.from(`Comment\0${note}`, 'latin1'))] : []),
    chunk('IDAT', deflateSync(Buffer.concat(Array(10).fill(row) as Buffer[]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function testRenderer() {
  const renderer = new Renderer();
  onTestFinished(() => renderer.close());
  return renderer;
}

/** Stands in for an outside website and counts visits. */
async function outsideSite() {
  let visits = 0;
  const server = createServer((_request, response) => {
    visits += 1;
    response.writeHead(200, { 'Content-Type': 'text/css', 'Access-Control-Allow-Origin': '*' }).end('body{background:red!important}');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, visits: () => visits };
}

describe('Safety 9: harmful visuals are made harmless', () => {
  it('HTML: no scripts, web addresses or local files', async () => {
    const site = await outsideSite();
    const file = join(temporaryFolder(), 'private.png');
    writeFileSync(file, redPng());
    const local = pathToFileURL(file).href;
    // Every trick below turns the green page red or visits the site if it works.
    const attack = (tricks: string) => `<!doctype html><html><head><style>html,body{margin:0;height:100%}body{background:green}</style>${tricks}</head><body></body></html>`;
    const tricks = `
      <link rel="stylesheet" href="${site.url}/style.css">
      <style>@import "${site.url}/import.css"; body{background-image:url("${local}")}</style>
      <script>document.documentElement.innerHTML='<body style="background:red">'; fetch('${site.url}/script')</script>
      <meta http-equiv="refresh" content="0;url=${site.url}/refresh">
      </head><body onload="document.body.style.background='red'">
      <img src="${site.url}/image.png" hidden><img src="x" onerror="document.body.style.background='red'" hidden>
      <iframe src="${site.url}/frame" style="position:absolute;left:-9999px"></iframe>
      <object data="${local}" style="position:absolute;left:-9999px"></object>`;

    // Control: in an ordinary browser, the same page does visit the site.
    const ordinary = await chromium.launch();
    await (await ordinary.newPage()).setContent(attack(tricks), { waitUntil: 'commit' }).catch(() => {});
    await expect.poll(site.visits).toBeGreaterThan(0);
    await ordinary.close();

    const before = site.visits();
    const renderer = testRenderer();
    const safe = await renderer.render({ kind: 'html', content: attack('') });
    const attacked = await renderer.render({ kind: 'html', content: attack(tricks) });
    expect(attacked.equals(safe)).toBe(true);
    expect(site.visits()).toBe(before);
    expect(renderer.refused.visuals).toBe(0);
  });

  it('SVG: no scripts, web addresses or local files', async () => {
    const site = await outsideSite();
    const file = join(temporaryFolder(), 'private.png');
    writeFileSync(file, redPng());
    const svg = (extra: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750"><rect id="r" width="1200" height="750" fill="green"/>${extra}</svg>`;
    const renderer = testRenderer();
    const safe = await renderer.render({ kind: 'svg', content: svg('') });
    const attacked = await renderer.render({ kind: 'svg', content: svg(`
      <script>document.getElementById('r').setAttribute('fill','red'); fetch('${site.url}')</script>
      <style>@import url("${site.url}/s.css");</style>
      <image href="${site.url}/i.png" width="0" height="0"/>
      <use href="${site.url}/u.svg#x"/>
      <foreignObject width="1" height="1"><iframe xmlns="http://www.w3.org/1999/xhtml" src="${site.url}/f" style="display:none"/></foreignObject>`) });
    const withFile = await renderer.render({ kind: 'svg', content: svg(`<image href="${pathToFileURL(file).href}" width="1200" height="750" preserveAspectRatio="none"/>`) });
    // Control: the comparison does notice red.
    const red = await renderer.render({ kind: 'svg', content: svg('<rect width="1200" height="750" fill="red"/>') });
    expect(red.equals(safe)).toBe(false);
    expect(attacked.equals(safe)).toBe(true);
    // A blocked image may leave a small "broken image" icon, but never the red file.
    expect(withFile.equals(red)).toBe(false);
    expect(site.visits()).toBe(0);
    expect(renderer.refused.visuals).toBe(0);
  });
});

describe('Safety 10: Inbox files are checked', () => {
  it('refuses fakes, links and paths outside the Inbox', () => {
    const root = temporaryFolder();
    const inbox = join(root, 'inbox');
    mkdirSync(join(inbox, 'folder.png'), { recursive: true });
    writeFileSync(join(root, 'outside.png'), redPng());
    writeFileSync(join(inbox, 'fake.png'), 'this is only text');
    writeFileSync(join(inbox, 'drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(inbox, 'empty.png'), '');
    writeFileSync(join(inbox, 'huge.png'), Buffer.concat([redPng(), Buffer.alloc(11 * 1024 * 1024)]));
    symlinkSync(join(root, 'outside.png'), join(inbox, 'link.png'));
    linkSync(join(root, 'outside.png'), join(inbox, 'hard-link.png'));
    symlinkSync(root, join(inbox, 'link-folder'));
    writeFileSync(join(inbox, 'good.png'), redPng());

    for (const name of [
      'fake.png', 'drawing.svg', 'empty.png', 'huge.png', 'link.png', 'hard-link.png', 'folder.png', 'missing.png',
      '../outside.png', join(root, 'outside.png'), 'link-folder/outside.png', '..\\outside.png', '..', '.', '',
    ]) expect(() => readInboxImage(inbox, name), name).toThrow();
    expect(readInboxImage(inbox, 'good.png').type).toBe('image/png');
  });

  it('refuses a file that only starts like an image', async () => {
    const fake = Buffer.concat([redPng().subarray(0, 8), Buffer.from('not really an image')]);
    expect(imageType(fake)).toBe('image/png');
    await expect(testRenderer().render({ kind: 'image', bytes: fake, type: 'image/png' }).then(() => 'accepted', () => 'refused')).resolves.toBe('refused');
  });

  it('refuses a damaged SVG but accepts one with no size', async () => {
    const renderer = testRenderer();
    const result = (content: string) => renderer.render({ kind: 'svg', content }).then(() => 'accepted', () => 'refused');
    expect(await result('<svg><not closed')).toBe('refused');
    expect(await result('<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>')).toBe('accepted');
    expect(await result('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9"/></svg>')).toBe('accepted');
  });

  it('keeps the picture at its own size and removes metadata', async () => {
    const original = redPng('sample-hidden-note');
    expect(original.includes('sample-hidden-note')).toBe(true);
    const clean = await testRenderer().render({ kind: 'image', bytes: original, type: 'image/png' });
    expect([clean.readUInt32BE(16), clean.readUInt32BE(20)]).toEqual([20, 10]);
    expect(clean.includes('sample-hidden-note')).toBe(false);
    expect(clean.includes('tEXt')).toBe(false);
  });
});
