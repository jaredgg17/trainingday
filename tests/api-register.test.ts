import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { NextRequest } from 'next/server';

// Mocks de dependencias (DB, bcrypt, rate-limit) para probar el handler aislado.
const { query, hash } = vi.hoisted(() => ({
  query: vi.fn(),
  hash: vi.fn(async () => 'hashed-pw'),
}));

vi.mock('@/lib/db', () => ({ default: { query } }));
vi.mock('bcryptjs', () => ({ default: { hash } }));
vi.mock('@/lib/rate-limit', () => ({
  enforceRateLimit: () => null,
  RATE_LIMITS: { register: { limit: 8, windowMs: 60_000 } },
}));

import { POST } from '@/app/api/auth/register/route';

function makeReq(body: unknown): NextRequest {
  return new Request('http://localhost/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

beforeEach(() => {
  query.mockReset();
  query.mockResolvedValue({ rows: [] });
});

describe('POST /api/auth/register', () => {
  it('rechaza contraseña débil con 400 y no toca la BD', async () => {
    const res = await POST(makeReq({ email: 'a@b.com', password: 'short' }));
    expect(res.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it('rechaza email inválido con 400', async () => {
    const res = await POST(makeReq({ email: 'no-email', password: 'abcd1234' }));
    expect(res.status).toBe(400);
  });

  it('registra con respuesta genérica 200 y email normalizado', async () => {
    const res = await POST(makeReq({ email: 'New@B.com', password: 'abcd1234' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ success: true });
    expect(query).toHaveBeenCalledOnce();
    // El INSERT recibe el email en minúsculas.
    expect(query.mock.calls[0][1][0]).toBe('new@b.com');
  });

  it('respuesta idéntica aunque el correo ya exista (anti-enumeración)', async () => {
    query.mockResolvedValue({ rows: [] }); // ON CONFLICT DO NOTHING → sin filas
    const res = await POST(makeReq({ email: 'existing@b.com', password: 'abcd1234' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
  });
});
