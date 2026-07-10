-- ============================================================
-- 0006_food — Aperitivos: catálogo colaborativo + registro de consumo
-- (DDL idempotente: seguro de re-aplicar sobre una BD existente)
--
-- food_products: catálogo COMPARTIDO de productos (por código de barras).
--   Los nutrientes se almacenan SIEMPRE por 100 g.
-- food_logs: consumo por usuario y día (nutrientes YA calculados para la
--   cantidad consumida — snapshot, no depende de food_products).
-- ============================================================

-- ------------------------------------------------------------
-- Catálogo compartido de productos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS food_products (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  barcode       TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  brand         TEXT,
  serving_size_g NUMERIC(7,2),                 -- tamaño de porción sugerido (nullable)
  -- Nutrientes POR 100 g
  calories      NUMERIC(7,2) NOT NULL,
  protein_g     NUMERIC(7,2) NOT NULL,
  carbs_g       NUMERIC(7,2) NOT NULL,
  fat_g         NUMERIC(7,2) NOT NULL,
  source        TEXT NOT NULL DEFAULT 'user',  -- 'off' (Open Food Facts) | 'user'
  created_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  verified      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_food_products_barcode ON food_products(barcode);

-- ------------------------------------------------------------
-- Registro de consumo por usuario/día
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS food_logs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  product_id  UUID REFERENCES food_products(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,                   -- snapshot del nombre al registrar
  quantity_g  NUMERIC(7,2) NOT NULL,
  -- Nutrientes YA calculados para quantity_g (no por 100 g)
  calories    NUMERIC(7,2) NOT NULL,
  protein_g   NUMERIC(7,2) NOT NULL,
  carbs_g     NUMERIC(7,2) NOT NULL,
  fat_g       NUMERIC(7,2) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_food_logs_user_date ON food_logs(user_id, log_date DESC);
