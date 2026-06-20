import { Pool, type PoolClient } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var pgPool: Pool | undefined;
}

// Reusar la instancia entre hot-reloads en desarrollo
const pool =
  globalThis.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.pgPool = pool;
}

/**
 * Ejecuta `fn` dentro de una transacción (BEGIN/COMMIT, ROLLBACK ante error)
 * usando un client dedicado del pool. Garantiza atomicidad en escrituras
 * multi-paso. El client se libera siempre.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Si el ROLLBACK falla, propagamos el error original de todos modos.
    }
    throw err;
  } finally {
    client.release();
  }
}

export default pool;
