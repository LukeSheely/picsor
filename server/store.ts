import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Card, Label, Reported, Settings, Tool } from '../shared/types.ts';
import { UNKNOWN_AFTER_MS, type CardFacts, type cardStatus } from './card-status.ts';
import { privateFolder, type Folders } from './paths.ts';

const KEEP_MS = 14 * 24 * 60 * 60 * 1000;

interface TaskRow {
  id: string;
  tool: Tool;
  title: string;
  folder: string | null;
  reported: Reported;
  reported_at: number;
  last_report_at: number;
  pinned: number;
  run: number;
}
interface PictureRow {
  id: string;
  task_id: string;
  label: Label;
  created_at: number;
  run: number;
  before: number;
}

export class Store {
  readonly inbox: string;
  readonly #data: string;
  readonly #status: typeof cardStatus;
  #db: DatabaseSync | undefined;

  constructor(folders: Folders, status: typeof cardStatus) {
    this.#data = privateFolder(folders.data);
    this.inbox = privateFolder(folders.inbox);
    this.#status = status;
  }

  get #dbFile() { return join(this.#data, 'picsor.db'); }
  get #pictureFolder() { return join(this.#data, 'pictures'); }
  get #settingsFile() { return join(this.#data, 'settings.json'); }

  /** Undefined when nothing is stored, so just looking at the wall never creates a database. */
  #open(create: boolean): DatabaseSync | undefined {
    if (this.#db || (!create && !existsSync(this.#dbFile))) return this.#db;
    const db = new DatabaseSync(this.#dbFile);
    if (process.platform !== 'win32') chmodSync(this.#dbFile, 0o600);
    db.exec(`
      PRAGMA secure_delete = ON;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, tool TEXT NOT NULL, title TEXT NOT NULL, folder TEXT,
        reported TEXT NOT NULL, reported_at INTEGER NOT NULL, last_report_at INTEGER NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0, run INTEGER NOT NULL DEFAULT 1
      ) STRICT;
      CREATE TABLE IF NOT EXISTS pictures (
        id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        label TEXT NOT NULL, created_at INTEGER NOT NULL,
        run INTEGER NOT NULL, before INTEGER NOT NULL
      ) STRICT;
    `);
    return (this.#db = db);
  }

  // Messages from tools

  startTask(tool: Tool, title: string, folder: string | undefined, now = Date.now()): string {
    const id = randomUUID();
    // With titles hidden, the title is dropped here and never reaches the disk.
    const kept = this.settings().hiddenTitles.includes(tool) ? '' : title;
    this.#open(true)!
      .prepare('INSERT INTO tasks (id, tool, title, folder, reported, reported_at, last_report_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, tool, kept, folder ?? null, 'working', now, now);
    return id;
  }

  setTitle(tool: Tool, id: string, title: string) {
    const kept = this.settings().hiddenTitles.includes(tool) ? '' : title;
    this.#open(false)?.prepare('UPDATE tasks SET title = ? WHERE id = ? AND tool = ?').run(kept, id, tool);
  }

  /** The task's folder and which round of work it is on. */
  task(id: string): { folder: string | null; run: number } | undefined {
    return this.#open(false)?.prepare('SELECT folder, run FROM tasks WHERE id = ?').get(id) as { folder: string | null; run: number } | undefined;
  }

  /** Update a task. Work after a finish starts a new run, which needs its own picture. A tool can only update its own tasks. Returns false if there is no such task. */
  report(tool: Tool, id: string, reported: Reported, now = Date.now()): boolean {
    const result = this.#open(false)
      ?.prepare(`UPDATE tasks SET
          reported_at = CASE WHEN reported = ?1 THEN reported_at ELSE ?2 END,
          run = run + (reported = 'finished' AND ?1 = 'working'),
          reported = ?1, last_report_at = ?2
        WHERE id = ?3 AND tool = ?4`)
      .run(reported, now, id, tool);
    return result !== undefined && Number(result.changes) > 0;
  }

  /** Save a finished PNG. Does nothing if the task was deleted while the picture was being made. */
  addPicture(taskId: string, label: Label, png: Buffer, { now = Date.now(), before = false, run = this.task(taskId)?.run } = {}): boolean {
    const db = this.#open(false);
    if (!db || run === undefined || !this.task(taskId)) return false;
    const id = randomUUID();
    writeFileSync(join(privateFolder(this.#pictureFolder), `${id}.png`), png, { mode: 0o600, flag: 'wx' });
    db.prepare('INSERT INTO pictures (id, task_id, label, created_at, run, before) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, taskId, label, now, run, before ? 1 : 0);
    return true;
  }

  // Reading, for the dashboard only

  cards(now = Date.now()): Card[] {
    const db = this.#open(false);
    if (!db) return [];
    const hidden = this.settings().hiddenTitles;
    const pictures = Map.groupBy(
      db.prepare('SELECT * FROM pictures ORDER BY created_at DESC, rowid DESC').all() as unknown as PictureRow[],
      (row) => row.task_id,
    );
    const tasks = db.prepare('SELECT * FROM tasks ORDER BY pinned DESC, rowid DESC').all() as unknown as TaskRow[];
    return tasks.map((task) => {
      const mine = pictures.get(task.id) ?? [];
      const facts: CardFacts = {
        reported: task.reported,
        hasPicture: mine.some((row) => row.run === task.run && row.before === 0),
        lastReportAt: task.last_report_at,
      };
      const status = this.#status(facts, now);
      return {
        id: task.id,
        tool: task.tool,
        title: hidden.includes(task.tool) || task.title === '' ? null : task.title,
        folder: task.folder,
        status,
        statusSince: status === 'unknown' ? task.last_report_at + UNKNOWN_AFTER_MS : task.reported_at,
        pinned: task.pinned === 1,
        pictures: mine.map((row) => ({ id: row.id, label: row.label, before: row.before === 1, createdAt: row.created_at })),
      };
    });
  }

  picture(id: string): Buffer | undefined {
    // The database lookup means only an ID PicsOr created can become a file name.
    const row = this.#open(false)?.prepare('SELECT id FROM pictures WHERE id = ?').get(id) as { id: string } | undefined;
    return row && readFileSync(join(this.#pictureFolder, `${row.id}.png`));
  }

  // Changes from the dashboard

  pin(id: string, pinned: boolean) {
    this.#open(false)?.prepare('UPDATE tasks SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id);
  }

  deletePicture(id: string) {
    const removed = this.#open(false)?.prepare('DELETE FROM pictures WHERE id = ? RETURNING id').get(id);
    if (removed) rmSync(join(this.#pictureFolder, `${id}.png`), { force: true });
  }

  deleteCard(id: string) {
    this.#open(false)?.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    this.#removeUnusedPictures();
  }

  deleteOld(now = Date.now()) {
    this.#open(false)?.prepare('DELETE FROM tasks WHERE pinned = 0 AND last_report_at < ?').run(now - KEEP_MS);
    this.#removeUnusedPictures();
  }

  /** Remove the database, every picture and everything in the Inbox. Settings and tokens stay. */
  deleteEverything() {
    this.close();
    for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(this.#dbFile + suffix, { force: true });
    rmSync(this.#pictureFolder, { recursive: true, force: true });
    // rmSync removes a link itself, never the file or folder it points to.
    for (const name of readdirSync(this.inbox)) rmSync(join(this.inbox, name), { recursive: true, force: true });
  }

  #removeUnusedPictures() {
    if (!existsSync(this.#pictureFolder)) return;
    const rows = (this.#open(false)?.prepare('SELECT id FROM pictures').all() ?? []) as unknown as { id: string }[];
    const used = new Set(rows.map((row) => `${row.id}.png`));
    for (const name of readdirSync(this.#pictureFolder)) {
      if (!used.has(name)) rmSync(join(this.#pictureFolder, name), { force: true });
    }
  }

  // Settings live outside the database so "Delete everything" can't silently turn hidden titles back on.
  // The pi extension reads the same file, so it can skip ignored folders without asking the server.

  settings(): Settings {
    const empty: Settings = { hiddenTitles: [], ignored: [], pages: {} };
    if (!existsSync(this.#settingsFile)) return empty;
    return { ...empty, ...(JSON.parse(readFileSync(this.#settingsFile, 'utf8')) as Partial<Settings>) };
  }

  #saveSettings(changes: Partial<Settings>) {
    const next = `${this.#settingsFile}.new`;
    writeFileSync(next, JSON.stringify({ ...this.settings(), ...changes }, null, 2), { mode: 0o600 });
    renameSync(next, this.#settingsFile);
  }

  hideTitles(tool: Tool, hidden: boolean) {
    const others = this.settings().hiddenTitles.filter((name) => name !== tool);
    this.#saveSettings({ hiddenTitles: hidden ? [...others, tool] : others });
  }

  /** Returns false if the folder isn't a full path. */
  ignore(folder: string, ignored: boolean): boolean {
    if (!isAbsolute(folder)) return false;
    const path = realFolder(folder);
    const others = this.settings().ignored.filter((other) => other !== path && other !== folder);
    this.#saveSettings({ ignored: ignored ? [...others, path] : others });
    return true;
  }

  registerPage(folder: string, address: string | null): boolean {
    if (!isAbsolute(folder)) return false;
    const { [realFolder(folder)]: _, [folder]: __, ...pages } = this.settings().pages;
    this.#saveSettings({ pages: address ? { ...pages, [realFolder(folder)]: address } : pages });
    return true;
  }

  /** The page registered for a folder, or for the closest folder above it. */
  pageFor(folder: string): string | undefined {
    const matches = Object.entries(this.settings().pages).filter(([parent]) => folder === parent || folder.startsWith(parent + sep));
    return matches.sort(([a], [b]) => b.length - a.length)[0]?.[1];
  }

  close() {
    this.#db?.close();
    this.#db = undefined;
  }
}

const realFolder = (folder: string) => (existsSync(folder) ? realpathSync(folder) : resolve(folder));
