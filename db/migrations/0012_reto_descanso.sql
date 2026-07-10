-- ============================================================
-- 0012_reto_descanso — Reto de recuperación activa en día de descanso
-- (DDL idempotente: seguro de re-aplicar)
--
-- Cierra el hueco de XP del día de descanso: un reto corto de movilidad da los
-- mismos +50 XP que un entrenamiento (xp_type='workout'), más un cofre de
-- premio sorpresa cuyos premios grandes son cosméticos/utilidad — nunca deciden
-- un empate en la liga (el XP del cofre está limitado a 3-5).
-- ============================================================

-- ------------------------------------------------------------
-- Reto de recuperación completado ese día. Idempotente: el UNIQUE evita repetir
-- el XP si el usuario completa el reto dos veces el mismo día.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recovery_challenge_completions (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, challenge_date)
);
CREATE INDEX IF NOT EXISTS idx_recovery_completions_user
  ON recovery_challenge_completions (user_id, challenge_date);

-- ------------------------------------------------------------
-- Log de aperturas del cofre de descanso. Una apertura por usuario por día
-- (el UNIQUE garantiza que recargar la página no permite volver a tirar los dados).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chest_openings (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  open_date     DATE NOT NULL,
  reward_type   TEXT NOT NULL,              -- 'none' | 'xp' | 'streak_freeze' | 'frame'
  reward_detail JSONB NOT NULL DEFAULT '{}', -- ej. { "xpAmount": 4 } o { "frameKey": "neon_cyan" }
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, open_date)
);

-- ------------------------------------------------------------
-- Catálogo estático de marcos de perfil cosméticos (bordes de avatar).
-- Se siembra una sola vez con INSERT ... ON CONFLICT DO NOTHING.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profile_frames (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  frame_key        TEXT UNIQUE NOT NULL,    -- 'bronze_classic' | 'neon_cyan' | 'lime_fire' | 'hologram'
  name             TEXT NOT NULL,           -- "Marco de Fuego Lima"
  gradient_classes TEXT NOT NULL,           -- clases Tailwind del gradiente
  rarity           TEXT NOT NULL DEFAULT 'common' -- 'common' | 'rare' | 'epic'
);

INSERT INTO profile_frames (frame_key, name, gradient_classes, rarity) VALUES
  ('bronze_classic', 'Marco de Bronce',     'from-orange-700 via-amber-600 to-orange-400', 'common'),
  ('neon_cyan',      'Marco Neón Cyan',      'from-cyan-300 via-cyan-500 to-slate-200',     'common'),
  ('lime_fire',      'Marco de Fuego Lima',  'from-lime-400 via-orange-400 to-lime-300',    'rare'),
  ('hologram',       'Marco Holográfico',    'from-fuchsia-400 via-cyan-400 to-lime-300',   'epic')
ON CONFLICT (frame_key) DO NOTHING;

-- ------------------------------------------------------------
-- Marcos que el usuario ya desbloqueó.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_unlocked_frames (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  frame_id    UUID NOT NULL REFERENCES profile_frames(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, frame_id)
);
CREATE INDEX IF NOT EXISTS idx_user_unlocked_frames_user
  ON user_unlocked_frames (user_id);

-- ------------------------------------------------------------
-- Marco actualmente equipado (NULL = sin marco).
-- ------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS active_frame_id UUID REFERENCES profile_frames(id);
