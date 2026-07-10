import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { auth, query, create } = vi.hoisted(() => ({
  auth: vi.fn(),
  query: vi.fn(),
  create: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth }));
vi.mock('@/lib/db', () => ({ default: { query } }));
vi.mock('@/lib/groq', () => ({
  default: { chat: { completions: { create } } },
  GROQ_MODEL: 'test-model',
}));
vi.mock('@/lib/rate-limit', () => ({
  enforceRateLimit: () => null,
  RATE_LIMITS: { chat: { limit: 15, windowMs: 60_000 } },
}));

import { POST } from '@/app/api/chat/route';

function makeReq(body: unknown): NextRequest {
  return new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

beforeEach(() => {
  auth.mockReset();
  query.mockReset();
  create.mockReset();
  // El plan se lee de la BD (rutina + dieta); la reserva atómica de cupo diario
  // (INSERT ... chat_usage_daily) devuelve el contador ya incrementado.
  query.mockImplementation((sql: string) =>
    /chat_usage_daily/.test(sql)
      ? Promise.resolve({ rowCount: 1, rows: [{ message_count: 1 }] })
      : Promise.resolve({ rows: [{ routine_data: {}, diet_data: {}, shopping_list: [] }] })
  );
});

describe('POST /api/chat', () => {
  it('responde 401 sin sesión', async () => {
    auth.mockResolvedValue(null);
    const res = await POST(makeReq({ message: 'hola' }));
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it('responde 400 con mensaje vacío', async () => {
    auth.mockResolvedValue({ user: { id: 'u1' } });
    const res = await POST(makeReq({ message: '   ' }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('devuelve la respuesta del coach con sesión válida', async () => {
    auth.mockResolvedValue({ user: { id: 'u1' } });
    create.mockResolvedValue({ choices: [{ message: { content: '¡Vamos con todo!' } }] });
    const res = await POST(makeReq({ message: '¿qué ceno hoy?' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.reply).toBe('¡Vamos con todo!');
    expect(json).toMatchObject({ usedToday: 1, maxPerDay: 2 });
    expect(create).toHaveBeenCalledOnce();
  });

  it('no confía en el cliente: lee el plan de la BD', async () => {
    auth.mockResolvedValue({ user: { id: 'u1' } });
    create.mockResolvedValue({ choices: [{ message: { content: 'ok' } }] });
    await POST(makeReq({ message: 'hola', context: { routine: { hackeado: true } } }));
    // Rutina + dieta del usuario, más la reserva atómica de cupo diario.
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('responde 403 sin cupo diario y no llama a Groq (reserva atómica sin fila)', async () => {
    auth.mockResolvedValue({ user: { id: 'u1' } });
    // El INSERT condicional (WHERE message_count < límite) no devuelve fila.
    query.mockImplementation((sql: string) =>
      /chat_usage_daily/.test(sql)
        ? Promise.resolve({ rowCount: 0, rows: [] })
        : Promise.resolve({ rows: [{ routine_data: {}, diet_data: {}, shopping_list: [] }] })
    );
    const res = await POST(makeReq({ message: 'hola' }));
    expect(res.status).toBe(403);
    expect((await res.json()).limitReached).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });
});
