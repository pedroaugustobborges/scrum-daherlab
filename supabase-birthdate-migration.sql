-- ============================================================
-- Migração: adiciona birthdate ao profiles e atualiza
--           admin_create_user para aceitar a data de nascimento
-- Run in: Supabase → SQL Editor
-- ============================================================

-- 0. Remove a versão anterior da função (assinatura muda)
DROP FUNCTION IF EXISTS admin_create_user(TEXT, TEXT, TEXT, TEXT);

-- 1. Garante que a coluna existe (idempotente)
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS birthdate DATE;

-- 2. Recria admin_create_user com user_birthdate
CREATE OR REPLACE FUNCTION admin_create_user(
  user_email      TEXT,
  user_password   TEXT,
  user_full_name  TEXT,
  user_cpf        TEXT    DEFAULT NULL,
  user_birthdate  DATE    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_caller_id uuid;
  v_is_admin  boolean;
  v_new_user  uuid;
BEGIN
  v_caller_id := auth.uid();

  SELECT is_admin INTO v_is_admin FROM profiles WHERE id = v_caller_id;
  IF NOT COALESCE(v_is_admin, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  -- Verifica e-mail duplicado
  SELECT id INTO v_new_user FROM auth.users WHERE email = user_email LIMIT 1;
  IF v_new_user IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Email já cadastrado');
  END IF;

  v_new_user := extensions.uuid_generate_v4();

  -- Cria usuário no auth
  INSERT INTO auth.users (
    id, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, raw_app_meta_data, raw_user_meta_data, aud, role
  ) VALUES (
    v_new_user,
    user_email,
    crypt(user_password, gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', user_full_name),
    'authenticated', 'authenticated'
  );

  -- Upsert no profile com CPF e data de nascimento
  INSERT INTO profiles (id, email, full_name, employee_internal_id, birthdate, created_at)
  VALUES (v_new_user, user_email, user_full_name, user_cpf, user_birthdate, now())
  ON CONFLICT (id) DO UPDATE
    SET full_name            = EXCLUDED.full_name,
        employee_internal_id = EXCLUDED.employee_internal_id,
        birthdate            = EXCLUDED.birthdate;

  RETURN jsonb_build_object('success', true, 'user_id', v_new_user);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

GRANT EXECUTE ON FUNCTION admin_create_user(TEXT, TEXT, TEXT, TEXT, DATE) TO authenticated;
