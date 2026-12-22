import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from '../shared/messages.ts';
import type { Tool } from '../shared/types.ts';
import { privateFolder } from './paths.ts';

export const newSecret = () => randomBytes(32).toString('base64url');

// Comparing hashes means response time reveals nothing useful about the real secret.
export const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');

/** Load each tool's token, creating it the first time. Returns a token -> tool lookup. */
export function loadTokens(dataFolder: string): (token: string) => Tool | undefined {
  const folder = privateFolder(join(dataFolder, 'tokens'));
  const byHash = new Map<string, Tool>();
  for (const tool of TOOLS) {
    const file = join(folder, tool);
    if (!existsSync(file)) writeFileSync(file, newSecret(), { mode: 0o600, flag: 'wx' });
    if (process.platform !== 'win32') chmodSync(file, 0o600);
    const token = readFileSync(file, 'utf8').trim();
    if (token.length < 40) throw new Error(`The token file for ${tool} is damaged. Delete it and restart PicsOr.`);
    byHash.set(hash(token), tool);
  }
  return (token) => byHash.get(hash(token));
}

/** One-time login codes and the browser sessions they create. Kept in memory only. */
export class Logins {
  #code: { hash: string; expires: number } | undefined;
  #sessions = new Set<string>();

  newCode(now = Date.now()): string {
    const code = newSecret();
    this.#code = { hash: hash(code), expires: now + 60_000 };
    return code;
  }

  /** Swap a valid code for a session ID. The code stops working after one use. */
  redeem(code: string, now = Date.now()): string | undefined {
    const current = this.#code;
    if (!current || current.expires < now || current.hash !== hash(code)) return undefined;
    this.#code = undefined;
    const session = newSecret();
    this.#sessions.add(hash(session));
    return session;
  }

  isSession = (session: string): boolean => this.#sessions.has(hash(session));
}
