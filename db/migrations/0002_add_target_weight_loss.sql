-- ============================================================
-- 0002_add_target_weight_loss
-- Columna objetivo de pérdida de peso (antes se creaba con un ALTER TABLE
-- ejecutado en cada request de onboarding vía ensureSchema(), ya eliminado).
-- ============================================================

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS target_weight_loss NUMERIC;
