-- ============================================================
-- 0013_antitrampa_liga — Juego limpio en la Liga (anti-trampa del XP)
-- (DDL idempotente: seguro de re-aplicar)
--
-- El XP de entrenamiento solo cuenta si el usuario pasó por el Modo Enfoque y
-- dedicó tiempo real a la sesión. La racha/anillo personal NUNCA se castiga:
-- estas tablas solo condicionan el XP competitivo de la Liga.
-- ============================================================

-- ------------------------------------------------------------
-- Sesión de Modo Enfoque: se crea al pulsar "Empezar Entrenamiento", ANTES de
-- que el usuario haga nada. started_at lo pone el servidor (nunca el cliente,
-- así no se puede falsear el reloj). consumed_at evita reusar el mismo id.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS workout_focus_sessions (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_minutes INTEGER NOT NULL,
  consumed_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_user ON workout_focus_sessions (user_id, started_at DESC);

-- ------------------------------------------------------------
-- Marca el primer registro de actividad del día (solo se pone la primera vez,
-- nunca se sobreescribe). Se usa para la heurística anti-speedrun de la Liga.
-- ------------------------------------------------------------
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS day_started_at TIMESTAMPTZ;
