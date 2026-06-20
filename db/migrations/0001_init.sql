-- ============================================================
-- 0001_init — Esquema inicial de Training Day
-- (DDL idempotente: seguro de re-aplicar sobre una BD existente)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------
-- Usuarios (autenticación)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email                TEXT UNIQUE NOT NULL,
  password_hash        TEXT,                        -- NULL si autenticación con Google
  google_id            TEXT UNIQUE,
  name                 TEXT,
  image                TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Perfiles biométricos y de objetivos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_profiles (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id              UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  age                  INTEGER NOT NULL,
  gender               TEXT NOT NULL,               -- 'male' | 'female' | 'other'
  height_cm            NUMERIC(5,1) NOT NULL,
  weight_kg            NUMERIC(5,1) NOT NULL,
  activity_level       TEXT NOT NULL,               -- 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
  training_location    TEXT NOT NULL,               -- 'home' | 'gym'
  weekly_time_hours    INTEGER NOT NULL,
  main_goal            TEXT NOT NULL,               -- 'lose_weight' | 'gain_muscle' | 'maintain' | 'endurance'
  dietary_preferences  TEXT[] NOT NULL DEFAULT '{}', -- ['vegan', 'keto', 'gluten_free', ...]
  medical_restrictions TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Rutinas semanales generadas por IA
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS routines (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date         DATE NOT NULL,
  week_end_date           DATE,                    -- NULL hasta que se archiva
  routine_data            JSONB NOT NULL,           -- estructura completa de 7 días con ejercicios
  justificacion_progreso  TEXT,                    -- justificación de progresión generada por IA
  is_active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Dietas semanales generadas por IA
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diets (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date         DATE NOT NULL,
  week_end_date           DATE,                    -- NULL hasta que se archiva
  diet_data               JSONB NOT NULL,           -- desayuno/almuerzo/cena/snacks + macronutrientes
  shopping_list           JSONB,                   -- checklist de ingredientes para la semana
  justificacion_progreso  TEXT,                    -- justificación de progresión generada por IA
  is_active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Registro diario (racha / streak + hidratación)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_logs (
  id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date                 DATE NOT NULL,
  workout_completed        BOOLEAN NOT NULL DEFAULT FALSE,
  meals_completed          INTEGER NOT NULL DEFAULT 0,   -- 0-4: desayuno, almuerzo, cena, snack
  water_glasses            INTEGER NOT NULL DEFAULT 0,
  completed_exercises      JSONB NOT NULL DEFAULT '[]',  -- array de booleanos por ejercicio
  missing_exercises_reason TEXT,                         -- motivo si rutina quedó incompleta
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, log_date)
);

-- ------------------------------------------------------------
-- Historial de peso para gráfica de evolución
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weight_logs (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recorded_date DATE NOT NULL,
  weight_kg     NUMERIC(5,1) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, recorded_date)
);

-- ------------------------------------------------------------
-- Índices de rendimiento
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_routines_user_week   ON routines(user_id, week_start_date DESC);
CREATE INDEX IF NOT EXISTS idx_diets_user_week      ON diets(user_id, week_start_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON daily_logs(user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_weight_logs_user_date ON weight_logs(user_id, recorded_date DESC);
