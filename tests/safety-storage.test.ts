import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { privateFolder } from '../server/paths.ts';
import type { Status } from '../shared/types.ts';
import { letIn, sameStatus, temporaryFolder, testApp, until } from './helpers.ts';

const SVG = { kind: 'svg', content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>' };
const png = Buffer.from('sample');

describe('Safety 11: Delete everything', () => {
  it('leaves no database, pictures or Inbox files, and no picture arrives late', async () => {
    const app = await testApp({ check: letIn, status: sameStatus });
    const { taskId } = JSON.parse((await app.send('start', { title: 'Sample title' })).body) as { taskId: string };
    await app.send('finish', { taskId, visual: SVG });
    await until(() => app.store.cards()[0]?.pictures.length === 1, 'the picture');
    expect(readdirSync(app.folders.data).sort()).toEqual(['pictures', 'picsor.db', 'tokens'].sort());

    writeFileSync(join(app.folders.inbox, 'sample.png'), 'x');
    mkdirSync(join(app.folders.inbox, 'folder'));
    writeFileSync(join(app.folders.inbox, 'folder', 'sample.txt'), 'x');
    const outside = join(app.root, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'keep.txt'), 'x');
    symlinkSync(outside, join(app.folders.inbox, 'link'));

    // Start another picture, then delete everything while it is being made.
    await app.send('finish', { taskId, visual: SVG });
    app.store.deleteEverything();
    await app.renderer.render({ kind: 'html', content: 'wait for the queue' });

    expect(readdirSync(app.folders.data)).toEqual(['tokens']);
    expect(readdirSync(app.folders.inbox)).toEqual([]);
    expect(existsSync(join(outside, 'keep.txt'))).toBe(true);
    expect(app.store.cards()).toEqual([]);
    expect(readdirSync(app.folders.data)).toEqual(['tokens']);
  });
});

describe('Safety 13: no picture, not done (needs Luke\'s status logic)', () => {
  it('shows Needs picture until a picture is really saved', async () => {
    const app = await testApp({ check: letIn });
    const status = async (): Promise<Status | undefined> => (await app.wall()).cards[0]?.status;
    const { taskId } = JSON.parse((await app.send('start', { title: 'Sample' })).body) as { taskId: string };
    expect(await status()).toBe('working');
    await app.send('finish', { taskId });
    expect(await status()).toBe('needs_picture');

    await app.send('finish', { taskId, visual: { kind: 'inbox', name: 'missing.png' } });
    await app.renderer.render({ kind: 'html', content: 'wait for the queue' });
    expect(await status()).toBe('needs_picture');

    await app.send('finish', { taskId, visual: SVG });
    await until(async () => (await status()) === 'done', 'Done');
    const [picture] = (await app.wall()).cards[0]!.pictures;
    expect(picture!.label).toBe('made_by_ai');
    app.store.deletePicture(picture!.id);
    expect(await status()).toBe('needs_picture');
  });
});

describe('saved data', () => {
  it('is private to this account', async (test) => {
    if (process.platform === 'win32') return test.skip('Windows uses access rules, which this test cannot read');
    const app = await testApp({ status: sameStatus });
    const id = app.store.startTask('pi', 'Sample', undefined);
    app.store.addPicture(id, 'captured', png);
    const mode = (...path: string[]) => statSync(join(app.folders.data, ...path)).mode & 0o777;
    expect([mode(), mode('tokens'), mode('pictures')]).toEqual([0o700, 0o700, 0o700]);
    expect([mode('picsor.db'), mode('tokens', 'pi'), mode('pictures', readdirSync(join(app.folders.data, 'pictures'))[0]!)]).toEqual([0o600, 0o600, 0o600]);
    expect(statSync(app.folders.inbox).mode & 0o777).toBe(0o700);
  });

  it('is deleted after 14 days unless pinned', async () => {
    const app = await testApp({ status: sameStatus });
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const old = app.store.startTask('pi', 'Old', undefined, now - 15 * day);
    app.store.addPicture(old, 'captured', png);
    const pinned = app.store.startTask('pi', 'Pinned', undefined, now - 15 * day);
    app.store.pin(pinned, true);
    app.store.startTask('pi', 'Recent', undefined, now - 13 * day);
    app.store.deleteOld(now);
    expect(app.store.cards().map((card) => card.title)).toEqual(['Pinned', 'Recent']);
    expect(readdirSync(join(app.folders.data, 'pictures'))).toEqual([]);
  });

  it('leaves out hidden titles, even after Delete everything', async () => {
    const app = await testApp({ status: sameStatus });
    app.store.startTask('claude', 'Earlier sample', undefined);
    app.store.hideTitles('claude', true);
    expect(app.store.cards()[0]!.title).toBeNull();
    app.store.deleteEverything();
    app.store.startTask('claude', 'zebra-sample', undefined);
    expect(app.store.cards()[0]!.title).toBeNull();
    app.store.close();
    expect(readFileSync(join(app.folders.data, 'picsor.db')).includes('zebra-sample')).toBe(false);
  });

  it('cannot be placed in a synced folder or code repository', () => {
    const root = temporaryFolder();
    expect(() => privateFolder(join(root, 'Dropbox', 'PicsOr'))).toThrow('synced');
    mkdirSync(join(root, 'project', '.git'), { recursive: true });
    expect(() => privateFolder(join(root, 'project', 'data'))).toThrow('repository');
  });
});
