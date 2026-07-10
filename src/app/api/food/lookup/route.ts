import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool from '@/lib/db';
import { barcodeSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { logError } from '@/lib/logger';
import { FOOD_PRODUCT_COLUMNS, mapFoodProductRow, type FoodProductRow } from '@/lib/food';
import type { FoodProduct } from '@/types/dashboard';

// Open Food Facts: API pública v2, sin key. Pedimos solo los campos necesarios.
const OFF_TIMEOUT_MS = 8_000;
const OFF_USER_AGENT = 'TrainingDay/1.0 (app de nutrición; contacto en repositorio)';

async function findLocal(barcode: string): Promise<FoodProduct | null> {
  const { rows } = await pool.query<FoodProductRow>(
    `SELECT ${FOOD_PRODUCT_COLUMNS} FROM food_products WHERE barcode = $1 LIMIT 1`,
    [barcode]
  );
  return rows[0] ? mapFoodProductRow(rows[0]) : null;
}

/** Nutrientes normalizados de Open Food Facts (por 100 g). */
interface OffNormalized {
  name: string;
  brand: string | null;
  serving_size_g: number | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** Convierte a número no negativo finito; si no es válido devuelve null. */
function nonNegativeNumber(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function fetchFromOff(barcode: string): Promise<OffNormalized | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,serving_quantity,nutriments`,
      { signal: controller.signal, headers: { 'User-Agent': OFF_USER_AGENT } }
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        brands?: string;
        serving_quantity?: unknown;
        nutriments?: Record<string, unknown>;
      };
    };
    // status 0 = producto no encontrado en OFF.
    if (data.status !== 1 || !data.product) return null;

    const p = data.product;
    const nutr = p.nutriments ?? {};
    const name = typeof p.product_name === 'string' ? p.product_name.trim() : '';
    const calories = nonNegativeNumber(nutr['energy-kcal_100g']);

    // Sin nombre o sin calorías la entrada es inservible → trátala como no encontrada.
    if (!name || calories == null) return null;

    return {
      name: name.slice(0, 200),
      brand:
        typeof p.brands === 'string' && p.brands.trim()
          ? p.brands.trim().slice(0, 200)
          : null,
      serving_size_g: nonNegativeNumber(p.serving_quantity),
      calories,
      protein_g: nonNegativeNumber(nutr['proteins_100g']) ?? 0,
      carbs_g: nonNegativeNumber(nutr['carbohydrates_100g']) ?? 0,
      fat_g: nonNegativeNumber(nutr['fat_100g']) ?? 0,
    };
  } catch {
    // timeout / red caída / JSON inválido → lo tratamos como no encontrado.
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function cacheOffProduct(barcode: string, off: OffNormalized): Promise<FoodProduct> {
  const insert = await pool.query<FoodProductRow>(
    `INSERT INTO food_products
       (barcode, name, brand, serving_size_g, calories, protein_g, carbs_g, fat_g, source, verified)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'off', false)
     ON CONFLICT (barcode) DO NOTHING
     RETURNING ${FOOD_PRODUCT_COLUMNS}`,
    [barcode, off.name, off.brand, off.serving_size_g, off.calories, off.protein_g, off.carbs_g, off.fat_g]
  );
  if (insert.rows[0]) return mapFoodProductRow(insert.rows[0]);

  // Otra petición lo insertó en paralelo (ON CONFLICT DO NOTHING): recupéralo.
  const existing = await findLocal(barcode);
  if (existing) return existing;
  throw new Error('No se pudo persistir el producto de Open Food Facts.');
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }

    const limited = enforceRateLimit(req, 'foodLookup', {
      ...RATE_LIMITS.foodLookup,
      userId: session.user.id,
    });
    if (limited) return limited;

    const parsed = barcodeSchema.safeParse(req.nextUrl.searchParams.get('barcode') ?? '');
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const barcode = parsed.data;

    // 1) Catálogo local compartido.
    const local = await findLocal(barcode);
    if (local) return NextResponse.json({ found: true, product: local });

    // 2) Open Food Facts (y cachea en el catálogo local si lo trae).
    const off = await fetchFromOff(barcode);
    if (off) {
      const product = await cacheOffProduct(barcode, off);
      return NextResponse.json({ found: true, product });
    }

    // 3) No encontrado en ningún lado — la Fase 2 permitirá agregarlo manualmente.
    return NextResponse.json({ found: false });
  } catch (err) {
    logError('GET /api/food/lookup', err);
    return NextResponse.json(
      { error: 'No se pudo buscar el producto. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}
