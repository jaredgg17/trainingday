-- ============================================================
-- 0010_liga_social — Fase 4A: amigos, reacciones y amuletos de racha
-- (DDL idempotente: seguro de re-aplicar)
-- ============================================================

-- ------------------------------------------------------------
-- Relación de amistad. Una sola fila por par, dirección requester → addressee.
-- status: 'pending' (solicitud manual sin responder) | 'accepted'
-- Las conexiones vía link de invitación se insertan directo en 'accepted'
-- (aceptar el link ya es el consentimiento).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS friendships (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  requester_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted'
  source        TEXT NOT NULL DEFAULT 'code',    -- 'code' | 'invite_link'
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at  TIMESTAMPTZ,
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);
CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships (addressee_id, status);
CREATE INDEX IF NOT EXISTS idx_friendships_requester ON friendships (requester_id, status);
-- Unicidad del PAR sin importar la dirección: dos flujos concurrentes no pueden
-- crear A→B y B→A a la vez (evita amistades duplicadas y amuletos dobles).
CREATE UNIQUE INDEX IF NOT EXISTS idx_friendships_pair
  ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

-- ------------------------------------------------------------
-- Reacciones rápidas entre amigos ("inyección de energía").
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS friend_reactions (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji        TEXT NOT NULL,       -- '🔥' | '💪' | '⚡'
  reaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Un mismo emoji una vez por día por par (evita spam, no bloquea variar el emoji).
  UNIQUE (from_user_id, to_user_id, emoji, reaction_date)
);
CREATE INDEX IF NOT EXISTS idx_reactions_to_user ON friend_reactions (to_user_id, reaction_date DESC);

-- ------------------------------------------------------------
-- Inventario de amuletos de racha (freeze). Se ganan por invitar amigos ahora;
-- en Fase 4C también se otorgarán por Top 3 semanal.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS streak_freeze_items (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quantity    INTEGER NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id)
);

-- ------------------------------------------------------------
-- Días en los que el usuario aplicó un amuleto (para que computeStreak los
-- cuente como activos sin necesitar entreno/agua/comida real ese día).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS streak_freeze_applications (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  freeze_date  DATE NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, freeze_date)
);
