# Base de datos — migraciones

La **única fuente de verdad** del esquema son los archivos SQL versionados en
[`db/migrations/`](./migrations). Ya no existe `init.sql` ni el viejo
`ensureSchema()` que corría un `ALTER TABLE` en cada request de onboarding.

## Convención

- Un archivo por cambio: `NNNN_descripcion.sql` (numeración incremental, p. ej.
  `0003_add_algo.sql`). Se aplican en orden alfabético.
- Escribe DDL **idempotente** cuando sea posible (`CREATE TABLE IF NOT EXISTS`,
  `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`). Así re-ejecutar el
  runner sobre una BD ya inicializada es seguro.

## Aplicar migraciones

```bash
# Usa DATABASE_URL del entorno (.env.local en local)
npm run db:migrate
```

El runner ([`migrate.mjs`](./migrate.mjs)) crea la tabla `schema_migrations`,
detecta las pendientes y aplica cada una dentro de su propia transacción,
registrando la versión al terminar.

## Docker

`docker-compose.yml` monta `./db/migrations` en
`/docker-entrypoint-initdb.d`, por lo que una **BD nueva** aplica todas las
migraciones automáticamente al levantarse por primera vez. Para una BD que ya
tiene datos (el volumen `postgres_data` ya existe), corre `npm run db:migrate`.

## Crear una nueva migración

1. Crea `db/migrations/000N_descripcion.sql` con tu cambio.
2. Corre `npm run db:migrate` (local) y verifica.
3. Commitea el archivo. En producción se aplica con el mismo comando.
