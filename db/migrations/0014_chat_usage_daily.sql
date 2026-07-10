-- ============================================================
-- 0014_chat_usage_daily — Límite diario de consultas al Coach IA
-- (DDL idempotente: seguro de re-aplicar)
--
-- El contador de "2 consultas" del Coach IA vivía solo en useState del cliente,
-- así que cambiar de pestaña o recargar lo reiniciaba a 0 (límite inexistente en
-- la práctica). Lo persistimos por usuario y por día de calendario. Se reinicia
-- solo porque se filtra por CURRENT_DATE — no hace falta ningún cron de limpieza.
-- ============================================================

CREATE TABLE IF NOT EXISTS chat_usage_daily (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  message_count INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, usage_date)
);
