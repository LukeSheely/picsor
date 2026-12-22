/** Allow each sender a fixed number of requests per minute. */
export class RateLimit {
  #counts = new Map<string, { start: number; count: number }>();

  allow(sender: string, perMinute: number, now = Date.now()): boolean {
    const current = this.#counts.get(sender);
    if (!current || now - current.start >= 60_000) {
      this.#counts.set(sender, { start: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= perMinute;
  }
}
