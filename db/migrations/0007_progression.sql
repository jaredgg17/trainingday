-- ============================================================
-- 0007_progression — Fase 2: progresión de cargas + contrato semanal
-- (DDL idempotente: seguro de re-aplicar sobre una BD existente)
--
-- exercise_weight_logs: historial de pesos/reps por ejercicio y día.
-- weekly_contracts: objetivo semanal del usuario (lunes→domingo).
-- user_badges: insignias ganadas (contrato cumplido, rachas, PRs).
-- ============================================================

-- ------------------------------------------------------------
-- Historial de pesos por ejercicio
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exercise_weight_logs (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  exercise_name   TEXT NOT NULL,
  weight_kg       NUMERIC(6,2),          -- NULL si es con peso corporal
  reps_achieved   INTEGER NOT NULL,
  sets_completed  INTEGER NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, log_date, exercise_name)
);
CREATE INDEX IF NOT EXISTS idx_ewl_user_exercise
  ON exercise_weight_logs (user_id, exercise_name, log_date DESC);

-- ------------------------------------------------------------
-- Contratos semanales
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weekly_contracts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,         -- siempre lunes
  goal_type       TEXT NOT NULL,         -- 'train_days' | 'water_streak' | 'meals_streak'
  goal_value      INTEGER NOT NULL,      -- nº de días objetivo (1-7)
  is_completed    BOOLEAN NOT NULL DEFAULT FALSE,
  evaluated_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_start_date)
);

-- ------------------------------------------------------------
-- Insignias del usuario
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_badges (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_type  TEXT NOT NULL,             -- 'weekly_contract' | 'streak_7' | 'streak_30' | 'pr_broken'
  badge_data  JSONB NOT NULL DEFAULT '{}',
  earned_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_badges_user ON user_badges (user_id, earned_at DESC);
