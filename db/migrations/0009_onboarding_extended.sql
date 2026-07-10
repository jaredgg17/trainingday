-- ============================================================
-- 0009_onboarding_extended — Campos extendidos del onboarding
-- Viven en user_profiles (donde ya está TODO el onboarding), NO en users.
-- Todos NULLABLE: los usuarios existentes no se ven afectados.
-- (DDL idempotente: seguro de re-aplicar)
-- ============================================================

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS sleep_hours          INT;           -- 4-10
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS stress_level         INT;           -- 1-5
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS job_type             TEXT;          -- 'sedentary' | 'light' | 'active'
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS meals_per_day_habit  INT;           -- 2-6
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS diet_type            TEXT;          -- 'omnivore' | 'vegetarian' | 'vegan' | 'gluten_free' | 'lactose_free'
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS food_restrictions    TEXT;          -- texto libre
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS supplements          TEXT[];        -- ['protein','creatine','none',...]
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS equipment            TEXT;          -- 'full_gym' | 'dumbbells' | 'bodyweight'
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS physical_limitations TEXT;          -- texto libre
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS experience_level     TEXT;          -- 'beginner' | 'intermediate' | 'advanced'
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS weekly_weight_goal_kg DECIMAL(3,2); -- 0.25 | 0.50 | 0.75 | 1.00 (solo perder grasa)
