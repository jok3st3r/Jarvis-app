/* eslint-disable */
// "Trust this phone": after Eli unlocks private mode once on a device, the app remembers it, and
// Jarvis starts unlocked on that device from then on. The cookie holds a random id; the list of
// trusted ids lives in Redis, so one device can be forgotten without touching the others.
import { redis } from '@/lib/redis';

export const TRUST_COOKIE = 'jarvis_device';
export const TRUST_MAX_AGE = 60 * 60 * 24 * 365; // one year

const key = (id: string) => `jarvis:device:${id}`;

export function readTrustCookie(cookieHeader: string | null): string | null {
  const m = /(?:^|;\s*)jarvis_device=([A-Za-z0-9_-]{20,})(?:;|$)/.exec(cookieHeader ?? '');
  return m ? m[1] : null;
}

export async function isTrustedDevice(cookieHeader: string | null): Promise<boolean> {
  const id = readTrustCookie(cookieHeader);
  if (!id) return false;
  try {
    return Boolean(await redis(['GET', key(id)]));
  } catch {
    return false; // if Redis is down, stay locked (safe side)
  }
}

export async function trustDevice(name: string): Promise<string | null> {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const value = JSON.stringify({ name: name.slice(0, 60), created: new Date().toISOString() });
  const ok = await redis(['SET', key(id), value, 'EX', String(TRUST_MAX_AGE)]);
  return ok === 'OK' ? id : null;
}

export async function forgetDevice(id: string) {
  await redis(['DEL', key(id)]);
}
