import type { Wall } from '../../shared/types.ts';

export class SignedOut extends Error {}

async function call(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) throw new SignedOut();
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

export const getWall = () => call('/api/wall') as Promise<Wall>;
export const change = (path: string, body: unknown) => call(path, body);

/** Swap the one-time code in the link for a cookie, and clear it from the address bar first. */
export async function signIn() {
  const code = location.hash.slice(1);
  if (!code) return;
  history.replaceState(null, '', '/');
  await call('/api/login', { code });
}
