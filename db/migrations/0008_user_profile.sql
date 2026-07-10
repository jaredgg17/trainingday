-- ============================================================
-- 0008_user_profile — Identidad de usuario (nombre, ID público, avatar)
-- (DDL idempotente: seguro de re-aplicar sobre una BD existente)
-- ============================================================

-- Nombre real del usuario
ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name  TEXT;

-- ID único visible para compartir con amigos (futuro sistema de amigos)
-- 6 dígitos, generado al crear cuenta, nunca cambia.
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_id INT UNIQUE;

-- Foto de perfil.
-- TODO: migrar a Cloudinary/S3/Supabase Storage antes de producción.
-- Por ahora se almacena como data URL base64 (jpg/png/webp convertido).
-- La foto subida por el usuario tiene prioridad sobre la foto de Google.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Rellenar display_id para usuarios existentes que no lo tienen.
-- floor(random()*900000+100000) → entero de 6 dígitos (100000–999999).
-- Bucle: el UNIQUE puede colisionar; reintenta hasta que todos tengan valor.
DO $$
BEGIN
  LOOP
    BEGIN
      UPDATE users
      SET display_id = floor(random() * 900000 + 100000)::INT
      WHERE display_id IS NULL;
      EXIT; -- sin colisión → terminamos
    EXCEPTION WHEN unique_violation THEN
      -- colisión de display_id en el lote → reintenta con nuevos aleatorios
    END;
  END LOOP;
END $$;
