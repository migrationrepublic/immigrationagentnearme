import { headers } from "next/headers";

interface RateLimitEntry {
  timestamps: number[];
}

export interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  minIntervalMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const store = new Map<string, RateLimitEntry>();
const MAX_STORE_SIZE = 5000;

function pruneStore(now: number, maxWindowMs: number) {
  if (store.size < MAX_STORE_SIZE) return;
  for (const [key, entry] of store.entries()) {
    const fresh = entry.timestamps.filter((ts) => now - ts < maxWindowMs);
    if (fresh.length === 0) {
      store.delete(key);
    } else {
      entry.timestamps = fresh;
    }
  }
}

/**
 * Extracts the best available client IP address from request headers.
 */
export async function getClientIp(): Promise<string> {
  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = hdrs.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Sliding-window rate limiter. Records an attempt when allowed.
 */
export function checkRateLimit(
  key: string,
  options: RateLimitOptions
): RateLimitResult {
  const now = Date.now();
  pruneStore(now, options.windowMs);

  const existing = store.get(key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => now - ts < options.windowMs);

  if (options.minIntervalMs && recent.length > 0) {
    const last = recent[recent.length - 1];
    const elapsed = now - last;
    if (elapsed < options.minIntervalMs) {
      const waitSec = Math.ceil((options.minIntervalMs - elapsed) / 1000);
      return { allowed: false, retryAfterSeconds: Math.max(1, waitSec) };
    }
  }

  if (recent.length >= options.maxRequests) {
    const oldest = recent[0];
    const waitMs = options.windowMs - (now - oldest);
    const waitSec = Math.ceil(waitMs / 1000);
    existing.timestamps = recent;
    store.set(key, existing);
    return { allowed: false, retryAfterSeconds: Math.max(1, waitSec) };
  }

  recent.push(now);
  existing.timestamps = recent;
  store.set(key, existing);
  return { allowed: true, retryAfterSeconds: 0 };
}
