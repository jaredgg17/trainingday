import { describe, it, expect, vi, afterEach } from 'vitest';
import type { NextRequest } from 'next/server';
import { rateLimit, enforceRateLimit } from '@/lib/rate-limit';

afterEach(() => {
  vi.useRealTimers();
});

describe('rateLimit (token bucket)', () => {
  it('permite hasta el límite y luego bloquea', () => {
    const cfg = { limit: 2, windowMs: 1000 };
    expect(rateLimit('k-allow', cfg).success).toBe(true);
    expect(rateLimit('k-allow', cfg).success).toBe(true);
    const third = rateLimit('k-allow', cfg);
    expect(third.success).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(third.remaining).toBe(0);
  });

  it('aísla claves distintas', () => {
    const cfg = { limit: 1, windowMs: 1000 };
    expect(rateLimit('k-a', cfg).success).toBe(true);
    expect(rateLimit('k-b', cfg).success).toBe(true);
  });

  it('se rellena con el paso del tiempo', () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const cfg = { limit: 1, windowMs: 1000 };
    expect(rateLimit('k-refill', cfg).success).toBe(true);
    expect(rateLimit('k-refill', cfg).success).toBe(false);
    vi.setSystemTime(1100); // pasó más de una ventana
    expect(rateLimit('k-refill', cfg).success).toBe(true);
  });
});

describe('enforceRateLimit', () => {
  const fakeReq = { headers: { get: () => null } } as unknown as NextRequest;

  it('devuelve null mientras hay cupo y 429 al excederse', () => {
    const cfg = { limit: 1, windowMs: 1000 };
    expect(enforceRateLimit(fakeReq, 'bucket-enforce', cfg)).toBeNull();
    const res = enforceRateLimit(fakeReq, 'bucket-enforce', cfg);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(429);
    expect(res?.headers.get('Retry-After')).toBeTruthy();
  });
});
