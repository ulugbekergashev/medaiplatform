/**
 * Tiny in-process LRU + TTL cache.
 * Deterministic generations (same prompt + model + temperature 0) can be served
 * from cache to cut cost/latency for 10k+ students hitting the same lessons.
 *
 * NOTE: in-process only. For multi-instance prod, swap behind this interface
 * with Redis/Upstash (same get/set signature).
 */
import { createHash } from 'crypto';

interface Entry<V> { value: V; expires: number; }

export class LruTtlCache<V = unknown> {
  private map = new Map<string, Entry<V>>();
  constructor(private max: number, private ttlMs: number) {}

  get(key: string): V | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (Date.now() > e.expires) { this.map.delete(key); return undefined; }
    // refresh LRU recency
    this.map.delete(key);
    this.map.set(key, e);
    return e.value;
  }

  set(key: string, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + this.ttlMs });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  get size() { return this.map.size; }
  clear() { this.map.clear(); }
}

export function hashKey(parts: unknown): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
}
