import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp';

const MAX_BYTES = 10 * 1024 * 1024;

/** Work out the real file type from its first bytes. The file name is ignored. */
export function imageType(bytes: Buffer): ImageType | undefined {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

/** Read one image from the Inbox. Throws for anything that isn't a plain image file directly inside it. */
export function readInboxImage(inbox: string, name: string): { bytes: Buffer; type: ImageType } {
  const refuse = () => new Error('Inbox file refused');
  if (name !== basename(name) || /[/\\:\0]/.test(name) || name.startsWith('.')) throw refuse();
  const path = join(inbox, name);
  const listed = lstatSync(path);
  if (!listed.isFile()) throw refuse(); // links and folders
  if (dirname(realpathSync(path)) !== realpathSync(inbox)) throw refuse();

  // O_NOFOLLOW: if the file is swapped for a link after the check above, opening it fails.
  const file = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(file);
    // More than one name means a hard link, which could be a file from outside the Inbox.
    if (!opened.isFile() || opened.nlink !== 1 || opened.ino !== listed.ino) throw refuse();
    if (opened.size === 0 || opened.size > MAX_BYTES) throw refuse();
    const bytes = readFileSync(file);
    const type = imageType(bytes);
    if (!type) throw refuse();
    return { bytes, type };
  } finally {
    closeSync(file);
  }
}

export const removeInboxFile = (inbox: string, name: string) => rmSync(join(inbox, basename(name)), { force: true });
