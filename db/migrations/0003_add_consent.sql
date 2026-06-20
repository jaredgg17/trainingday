-- ============================================================
-- 0003_add_consent
-- Marca de tiempo del consentimiento explícito (disclaimer médico + términos)
-- aceptado antes de generar el primer plan.
-- ============================================================

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS consent_accepted_at TIMESTAMPTZ;
