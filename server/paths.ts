import { existsSync, mkdirSync, chmodSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export interface Folders {
  data: string;
  inbox: string;
}

export function defaultFolders(platform = process.platform, env = process.env, home = homedir()): Folders {
  const inbox = join(home, 'PicsOr Inbox');
  if (platform === 'darwin') return { data: join(home, 'Library', 'Application Support', 'PicsOr'), inbox };
  if (platform === 'win32') return { data: join(env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'PicsOr'), inbox };
  return { data: join(env.XDG_DATA_HOME ?? join(home, '.local', 'share'), 'PicsOr'), inbox };
}

const SYNCED = /mobile documents|cloudstorage|dropbox|onedrive|google drive|icloud/i;

/** Create a folder only this account can open. Refuse synced folders and code repositories. */
export function privateFolder(path: string): string {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const real = realpathSync(path);
  if (SYNCED.test(real)) throw new Error('PicsOr folders cannot be inside a synced folder.');
  for (let dir = resolve(real); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) throw new Error('PicsOr folders cannot be inside a code repository.');
    if (dirname(dir) === dir) break;
  }
  // On Windows, chmod can't do this. The user profile's own access rules apply there.
  if (process.platform !== 'win32') chmodSync(real, 0o700);
  return real;
}
