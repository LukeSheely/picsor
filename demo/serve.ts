import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const TYPES: Record<string, string> = { html: 'text/html', css: 'text/css', js: 'text/javascript' };

/** Serve one sample site from this computer only. Sites are flat folders of HTML, CSS and JS. */
export async function serveSite(folder: string): Promise<{ address: string; close: () => void }> {
  const server = createServer((request, response) => {
    const name = (request.url ?? '/').split('?')[0]!.slice(1) || 'index.html';
    const type = /^[\w-]+\.(html|css|js)$/.exec(name)?.[1];
    const file = join(folder, name);
    if (!type || !existsSync(file)) return void response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': `${TYPES[type]}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    address: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    close: () => { server.closeAllConnections(); server.close(); },
  };
}
