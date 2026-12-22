import { createServer, request as httpRequest } from 'node:http';
import { connect, type Socket } from 'node:net';

export interface Gate {
  port: number;
  refused: () => number;
  close: () => void;
}

/**
 * A small proxy that is the screenshot browser's only way out. It passes requests to one
 * localhost address and refuses the rest. With no address, it refuses everything.
 *
 * Playwright's own request filter isn't enough: it doesn't see where a redirect goes next.
 */
export async function openGate(allowedAddress?: string): Promise<Gate> {
  const allowed = allowedAddress ? new URL(allowedAddress) : undefined;
  if (allowed && !['localhost', '127.0.0.1'].includes(allowed.hostname)) throw new Error('Only localhost pages are allowed');
  const allowedPort = Number(allowed?.port || 80);
  const isAllowed = (host: string, port: number) => allowed !== undefined && host === allowed.hostname && port === allowedPort;

  let refused = 0;
  const sockets = new Set<Socket>();

  const server = createServer((incoming, outgoing) => {
    let url: URL | undefined;
    try { url = new URL(incoming.url ?? ''); } catch { /* not a proxy request */ }
    if (!url || url.protocol !== 'http:' || !isAllowed(url.hostname, Number(url.port || 80))) {
      refused += 1;
      outgoing.writeHead(403).end();
      return;
    }
    const { 'proxy-connection': _, ...headers } = incoming.headers;
    const forward = httpRequest(
      { host: allowed!.hostname, port: allowedPort, method: incoming.method, path: url.pathname + url.search, headers },
      (reply) => { outgoing.writeHead(reply.statusCode ?? 502, reply.headers); reply.pipe(outgoing); },
    );
    forward.on('error', () => { if (!outgoing.headersSent) outgoing.writeHead(502); outgoing.end(); });
    incoming.pipe(forward);
  });

  // Browsers use CONNECT for https and for WebSockets, which dev servers use for live reload.
  server.on('connect', (incoming, client: Socket, head: Buffer) => {
    client.on('error', () => client.destroy());
    const [host = '', port = ''] = (incoming.url ?? '').split(':');
    if (!isAllowed(host, Number(port))) {
      refused += 1;
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const target = connect({ host, port: allowedPort }, () => {
      client.write('HTTP/1.1 200 OK\r\n\r\n');
      target.write(head);
      target.pipe(client).pipe(target);
    });
    target.on('error', () => client.destroy());
    client.on('close', () => target.destroy());
  });

  server.on('connection', (socket: Socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));

  return {
    port: (server.address() as { port: number }).port,
    refused: () => refused,
    close: () => { for (const socket of sockets) socket.destroy(); server.close(); },
  };
}
