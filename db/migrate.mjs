#!/usr/bin/env node
/**
 * Runner de migraciones SQL versionadas (fuente de verdad del esquema).
 *
 * Aplica en orden los archivos `db/migrations/NNNN_*.sql` que aún no estén
 * registrados en la tabla `schema_migrations`. Cada migración corre dentro de su
 * propia transacción. Las migraciones usan DDL idempotente (IF NOT EXISTS), así
 * que re-ejecutar sobre una BD ya inicializada (p. ej. por docker-entrypoint) es
 * seguro y simplemente registra las versiones.
 *
 * Uso:  DATABASE_URL=postgres://... node db/migrate.mjs
 *       npm run db:migrate
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, 'migrations');

// Node no carga .env por sí solo (a diferencia de Next). Cargamos .env y
// .env.local de la raíz del proyecto sin añadir dependencias.
function loadEnvFiles() {
  for (const file of ['.env', '.env.local']) {
    const path = join(here, '..', file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      const key = match[1];
      if (process.env[key] !== undefined) continue;
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}

loadEnvFiles();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('ERROR: DATABASE_URL no está definido.');
  process.exit(1);
}

async function main() {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.version));

    let count = 0;
    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (applied.has(version)) continue;

      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      process.stdout.write(`→ Aplicando ${file} ... `);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
        await client.query('COMMIT');
        console.log('OK');
        count += 1;
      } catch (err) {
        await client.query('ROLLBACK');
        console.log('FALLÓ (revertida)');
        throw err;
      }
    }

    console.log(count === 0 ? 'Sin migraciones pendientes.' : `${count} migración(es) aplicada(s).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
