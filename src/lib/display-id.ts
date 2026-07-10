/**
 * `display_id`: identificador público de 6 dígitos (100000–999999) que el
 * usuario comparte con amigos. Se genera al crear la cuenta y NUNCA cambia.
 *
 * Es UNIQUE en la BD, así que en la inserción hay que reintentar si colisiona
 * (probabilidad ínfima con <900k usuarios, pero la cubrimos).
 */

/** Entero aleatorio de 6 dígitos. */
export function generateDisplayId(): number {
  return Math.floor(Math.random() * 900000 + 100000);
}

/** Código de error de Postgres para violación de restricción UNIQUE. */
export const PG_UNIQUE_VIOLATION = '23505';

/** true si el error es una colisión de la restricción UNIQUE de display_id. */
export function isDisplayIdCollision(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string };
  return e?.code === PG_UNIQUE_VIOLATION && (e.constraint ?? '').includes('display_id');
}
