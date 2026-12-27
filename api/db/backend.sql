-- ============================================================================
-- TEST-SKILL - Backend Database (PL/pgSQL)
-- Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan
-- Dinas Kesehatan Kabupaten Kutai Kartanegara
-- ----------------------------------------------------------------------------
-- Arsitektur: GitHub Pages (frontend statis) + Neon PostgreSQL (backend).
-- Seluruh logika bisnis API (sebelumnya di api/routes/*.js pada server Node)
-- dipindahkan ke fungsi PL/pgSQL ts_* di sini, sehingga Neon benar-benar
-- menjadi backend aplikasi.
--
-- Model keamanan:
--   * Frontend TERHUBUNG ke Neon dengan peran DB TERBATAS "ts_app" (dibuat
--     lewat `npm run approle`). Peran ini TIDAK punya hak akses tabel apa pun;
--     hanya boleh EXECUTE fungsi ts_*.
--   * Semua fungsi ts_* bersifat SECURITY DEFINER: akses tabel divalidasi
--     DI DALAM fungsi (peran, kepemilikan data, sesi, batas percobaan login),
--     sehingga penelepon tidak dapat melewatinya.
--   * Audit trail ditulis di dalam fungsi (atomik bersama perubahan data).
--   * Perubahan multi-tabel (finalisasi nilai, penetapan skill, buat akun)
--     berjalan dalam SATU transaksi karena setiap pemanggilan fungsi
--     PostgreSQL adalah satu transaksi atomik.
--
-- Kode error: fungsi memunculkan RAISE EXCEPTION dengan ERRCODE 'TSxyz'
-- (xyz = kode HTTP, mis. TS401) agar frontend menerjemahkannya kembali
-- menjadi status HTTP yang sama seperti API Node sebelumnya.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Hapus versi lama semua fungsi backend agar migrasi selalu bersih.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS fn
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.proname LIKE 'ts\_%' OR p.proname LIKE '\_ts\_%')
  LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || r.fn;
  END LOOP;
END $$;

-- ============================================================================
-- HELPER
-- ============================================================================

-- _ts_ctx(p_token, p_allow_locked): validasi sesi + muat pengguna.
-- ERRCODE:
--   TS401 token tidak valid/kadaluarsa, TS401 versi token berubah,
--   TS403 akun nonaktif, TS403 wajib ganti kata sandi.
CREATE OR REPLACE FUNCTION _ts_ctx(p_token uuid, p_allow_locked boolean DEFAULT false)
RETURNS TABLE (user_id uuid, username text, full_name text, email text,
               role text, must_change boolean, token_version int)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_rec record;
BEGIN
  SELECT u.id AS uid, u.username AS uname, u.full_name AS fname, u.email AS mail,
         r.code AS rcode, u.must_change_password AS mcp, u.token_version AS tv,
         u.is_active AS act
  INTO v_rec
  FROM app_sessions s
  JOIN users u ON u.id = s.user_id
  JOIN roles r ON r.id = u.role_id
  WHERE s.token = p_token
    AND s.expires_at > now()
    AND u.deleted_at IS NULL;

  IF v_rec IS NULL THEN
    RAISE EXCEPTION 'Sesi tidak valid. Silakan login kembali.' USING ERRCODE = 'TS401';
  END IF;
  IF NOT v_rec.act THEN
    RAISE EXCEPTION 'Akun dinonaktifkan. Hubungi Superadmin.' USING ERRCODE = 'TS403';
  END IF;
  IF v_rec.tv <> (SELECT s.token_version FROM app_sessions s WHERE s.token = p_token) THEN
    RAISE EXCEPTION 'Sesi berakhir karena perubahan kata sandi. Silakan login kembali.' USING ERRCODE = 'TS401';
  END IF;
  IF v_rec.mcp AND NOT p_allow_locked THEN
    RAISE EXCEPTION 'Anda wajib mengganti kata sandi terlebih dahulu.' USING ERRCODE = 'TS403';
  END IF;

  user_id := v_rec.uid; username := v_rec.uname; full_name := v_rec.fname;
  email := v_rec.mail; role := v_rec.rcode; must_change := v_rec.mcp;
  token_version := v_rec.tv;
  RETURN NEXT;
END;
$fn$;

-- _ts_check_role: RBAC di dalam database.
CREATE OR REPLACE FUNCTION _ts_check_role(p_role text, p_allowed text[])
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF p_role IS NULL OR NOT (p_role = ANY(p_allowed)) THEN
    RAISE EXCEPTION 'Anda tidak memiliki hak akses untuk aksi ini.' USING ERRCODE = 'TS403';
  END IF;
END;
$fn$;

-- _ts_audit: tulis satu baris audit_logs.
CREATE OR REPLACE FUNCTION _ts_audit(p_user_id uuid, p_role text, p_action text,
  p_entity_type text, p_entity_id text, p_description text,
  p_old jsonb DEFAULT NULL, p_new jsonb DEFAULT NULL, p_ip text DEFAULT NULL, p_ua text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  INSERT INTO audit_logs (user_id, role, action, entity_type, entity_id,
                          description, old_values, new_values, ip_address, user_agent)
  VALUES (p_user_id, p_role, p_action, p_entity_type,
          left(p_entity_id, 80), p_description, p_old, p_new, p_ip, p_ua);
END;
$fn$;

-- _ts_avatar_url: bentuk URL avatar dari referensi tersimpan (sama dengan server lama).
CREATE OR REPLACE FUNCTION _ts_avatar_url(p_path text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF p_path IS NULL OR p_path = '' THEN RETURN NULL; END IF;
  IF p_path LIKE 'http://%' OR p_path LIKE 'https://%' THEN RETURN p_path; END IF;
  IF p_path LIKE 'db:%' THEN RETURN '/api/blob/' || substring(p_path from 4); END IF;
  RETURN '/api/avatars/' || regexp_replace(p_path, '^local:', '');
END;
$fn$;

-- _ts_json_diff: selisih lama vs baru untuk audit (format {field:{lama,baru}}).
CREATE OR REPLACE FUNCTION _ts_json_diff(p_old jsonb, p_new jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  RETURN COALESCE((
    SELECT jsonb_object_agg(k, jsonb_build_object('lama', p_old -> k, 'baru', p_new -> k))
    FROM jsonb_object_keys(p_new) AS k
    WHERE COALESCE(p_old ->> k, '') IS DISTINCT FROM COALESCE(p_new ->> k, '')
  ), '{}'::jsonb);
END;
$fn$;

-- _ts_gen_password: kata sandi sementara acak (memenuhi kebijakan kata sandi).
CREATE OR REPLACE FUNCTION _ts_gen_password()
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_upper text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_lower text := 'abcdefghijkmnopqrstuvwxyz';
  v_digit text := '23456789';
  v_symbol text := '!@#$%&*?';
  v_all   text;
  v_chars text[] := ARRAY[]::text[];
  v_i int; v_j int; v_tmp text;
BEGIN
  v_all := v_upper || v_lower || v_digit || v_symbol;
  v_chars := v_chars || substr(v_upper, 1 + floor(random() * length(v_upper))::int, 1);
  v_chars := v_chars || substr(v_lower, 1 + floor(random() * length(v_lower))::int, 1);
  v_chars := v_chars || substr(v_digit, 1 + floor(random() * length(v_digit))::int, 1);
  v_chars := v_chars || substr(v_symbol, 1 + floor(random() * length(v_symbol))::int, 1);
  FOR v_i IN 1 .. 6 LOOP
    v_chars := v_chars || substr(v_all, 1 + floor(random() * length(v_all))::int, 1);
  END LOOP;
  -- Fisher-Yates shuffle
  FOR v_i IN REVERSE array_length(v_chars, 1) .. 2 LOOP
    v_j := 1 + floor(random() * v_i)::int;
    v_tmp := v_chars[v_i]; v_chars[v_i] := v_chars[v_j]; v_chars[v_j] := v_tmp;
  END LOOP;
  RETURN array_to_string(v_chars, '');
END;
$fn$;

-- _ts_pct: persentase 1 desimal (0 bila pembagi 0).
CREATE OR REPLACE FUNCTION _ts_pct(p_a numeric, p_b numeric)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF p_b IS NULL OR p_b = 0 THEN RETURN 0; END IF;
  RETURN round(p_a / p_b * 1000, 1) / 10;
END;
$fn$;

-- _ts_examiner_of: profil penguji milik pengguna (atau NULL).
CREATE OR REPLACE FUNCTION _ts_examiner_of(p_user_id uuid)
RETURNS examiners LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_e examiners;
BEGIN
  SELECT * INTO v_e FROM examiners WHERE user_id = p_user_id AND deleted_at IS NULL;
  RETURN v_e;
END;
$fn$;

-- _ts_participant_of: profil peserta milik pengguna (atau NULL).
CREATE OR REPLACE FUNCTION _ts_participant_of(p_user_id uuid)
RETURNS participants LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_p participants;
BEGIN
  SELECT * INTO v_p FROM participants WHERE user_id = p_user_id AND deleted_at IS NULL;
  RETURN v_p;
END;
$fn$;

-- _ts_assert_assigned: peserta benar-benar ditugaskan kepada penguji ini.
CREATE OR REPLACE FUNCTION _ts_assert_assigned(p_examiner_id uuid, p_participant_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ok boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM examiner_assignments WHERE examiner_id = p_examiner_id AND participant_id = p_participant_id
    UNION ALL
    SELECT 1 FROM participant_skills WHERE examiner_id = p_examiner_id AND participant_id = p_participant_id
  ) INTO v_ok;
  RETURN COALESCE(v_ok, false);
END;
$fn$;

-- ts_grant_app_role: kunci hak akses peran ts_app (REVOKE dari PUBLIC,
-- GRANT EXECUTE fungsi backend saja). Dipanggil migrate & create-app-role.
CREATE OR REPLACE FUNCTION ts_grant_app_role()
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE r record; v_msg text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ts_app') THEN
    RETURN 'Peran "ts_app" belum dibuat. Jalankan: npm run approle';
  END IF;
  GRANT USAGE ON SCHEMA public TO ts_app;
  FOR r IN
    SELECT p.oid::regprocedure AS fn
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.proname LIKE 'ts\_%' OR p.proname LIKE '\_ts\_%')
  LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || r.fn || ' FROM PUBLIC';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || r.fn || ' TO ts_app';
  END LOOP;
  -- Pastikan ts_app tidak punya akses langsung ke tabel apa pun.
  EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ts_app';
  EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ts_app';
  RETURN 'ok';
END;
$fn$;
-- ============================================================================
-- AUTENTIKASI
-- ============================================================================

-- Login dengan pembatasan percobaan (berbasis audit_logs, sama seperti server lama).
CREATE OR REPLACE FUNCTION ts_login(p_username text, p_password text, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_uname text;
  v_user users%ROWTYPE;
  v_role text;
  v_max int; v_lock int;
  v_lockrow record;
  v_secs int; v_mins int;
  v_ok boolean;
  v_token uuid;
BEGIN
  IF p_username IS NULL OR p_password IS NULL OR p_username = '' OR p_password = '' THEN
    RAISE EXCEPTION 'Username dan kata sandi wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  v_uname := lower(btrim(p_username));

  v_max  := COALESCE((SELECT (value)::int FROM system_settings WHERE key = 'login_max_attempts'), 5);
  v_lock := COALESCE((SELECT (value)::int FROM system_settings WHERE key = 'lockout_minutes'), 15);
  IF v_max IS NULL OR v_max < 3 THEN v_max := 5; END IF;
  IF v_lock IS NULL OR v_lock < 5 THEN v_lock := 15; END IF;

  SELECT count(*)::int AS c, max(created_at) AS last INTO v_lockrow
  FROM audit_logs
  WHERE action = 'LOGIN_FAILED' AND entity_id = v_uname
    AND created_at > now() - make_interval(mins => v_lock);
  IF v_lockrow.c >= v_max THEN
    v_secs := CASE WHEN v_lockrow.last IS NULL THEN v_lock * 60
                   ELSE GREATEST(0, v_lock * 60 - floor(extract(epoch FROM (now() - v_lockrow.last)))::int) END;
    v_mins := GREATEST(1, ceil(v_secs / 60.0)::int);
    RETURN jsonb_build_object('__error', jsonb_build_object(
      'message', 'Terlalu banyak percobaan login gagal. Coba lagi dalam ' || v_mins || ' menit.',
      'code', 'TS429'));
  END IF;

  SELECT * INTO v_user FROM users u
  WHERE lower(u.username) = v_uname AND u.deleted_at IS NULL;

  IF v_user.id IS NOT NULL THEN
    SELECT r.code INTO v_role FROM roles r WHERE r.id = v_user.role_id;
    v_ok := (crypt(p_password, v_user.password_hash) = v_user.password_hash);
  ELSE
    v_ok := false;
  END IF;

  IF v_user.id IS NULL OR NOT v_ok THEN
    PERFORM _ts_audit(v_user.id, v_role, 'LOGIN_FAILED', 'auth', v_uname,
      'Percobaan login gagal untuk username "' || v_uname || '".', NULL, NULL, p_ip, p_ua);
    -- Audit gagal login HARUS tersimpan meski permintaan "gagal": karena satu
    -- pemanggilan fungsi = satu transaksi (RAISE akan mengembalikan semua),
    -- kesalahan dikirim sebagai penanda __error dan diterjemahkan frontend.
    RETURN jsonb_build_object('__error', jsonb_build_object(
      'message', 'Username atau kata sandi salah.', 'code', 'TS401'));
  END IF;
  IF NOT v_user.is_active THEN
    RETURN jsonb_build_object('__error', jsonb_build_object(
      'message', 'Akun dinonaktifkan. Hubungi Superadmin.', 'code', 'TS403'));
  END IF;

  UPDATE users SET last_login_at = now() WHERE id = v_user.id;
  DELETE FROM app_sessions WHERE expires_at < now();
  INSERT INTO app_sessions (user_id, token_version, ip_address, user_agent)
  VALUES (v_user.id, v_user.token_version, left(COALESCE(p_ip, ''), 64), p_ua)
  RETURNING token INTO v_token;

  PERFORM _ts_audit(v_user.id, v_role, 'LOGIN', 'auth', v_user.username,
    'Login berhasil untuk "' || v_user.username || '" (' || v_role || ').', NULL, NULL, p_ip, p_ua);

  RETURN jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_user.id, 'username', v_user.username, 'full_name', v_user.full_name,
      'email', v_user.email, 'role', v_role, 'must_change_password', v_user.must_change_password),
    'must_change_password', v_user.must_change_password,
    'token', v_token);
END;
$fn$;

-- Logout: hapus sesi + audit (token tidak valid tetap sukses, seperti server lama).
CREATE OR REPLACE FUNCTION ts_logout(p_token uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token, true);
  IF v_ctx.user_id IS NOT NULL THEN
    PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'LOGOUT', 'auth', v_ctx.username, 'Logout berhasil.',
      NULL, NULL, p_ip, p_ua);
  END IF;
  DELETE FROM app_sessions WHERE token = p_token;
  RETURN jsonb_build_object('logged_out', true);
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE LIKE 'TS%' THEN
    DELETE FROM app_sessions WHERE token = p_token;
    RETURN jsonb_build_object('logged_out', true);
  END IF;
  RAISE;
END;
$fn$;

-- Profil sesi aktif.
CREATE OR REPLACE FUNCTION ts_me(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_avatar text; v_path text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token, true);
  IF v_ctx.role = 'peserta' THEN
    SELECT pp.avatar_path INTO v_path
    FROM participant_profiles pp
    JOIN participants p ON p.id = pp.participant_id
    WHERE p.user_id = v_ctx.user_id;
    v_avatar := _ts_avatar_url(v_path);
  END IF;
  RETURN jsonb_build_object('user', jsonb_build_object(
    'id', v_ctx.user_id, 'username', v_ctx.username, 'full_name', v_ctx.full_name,
    'email', v_ctx.email, 'role', v_ctx.role, 'must_change_password', v_ctx.must_change,
    'avatar_url', v_avatar));
END;
$fn$;

-- Ganti kata sandi sendiri (wajib pada login pertama / setelah reset).
CREATE OR REPLACE FUNCTION ts_change_password(p_token uuid, p_current text, p_new text, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_user users%ROWTYPE; v_new_tv int;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token, true);
  IF p_current IS NULL OR p_new IS NULL OR p_current = '' OR p_new = '' THEN
    RAISE EXCEPTION 'Kata sandi lama dan baru wajib diisi.' USING ERRCODE = 'TS400';
  END IF;

  SELECT * INTO v_user FROM users WHERE id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_user.id IS NULL THEN
    RAISE EXCEPTION 'Sesi tidak valid.' USING ERRCODE = 'TS401';
  END IF;
  IF crypt(p_current, v_user.password_hash) <> v_user.password_hash THEN
    RAISE EXCEPTION 'Kata sandi lama tidak sesuai.' USING ERRCODE = 'TS400';
  END IF;
  IF length(p_new) < 8 OR p_new !~ '[A-Z]' OR p_new !~ '[a-z]' OR p_new !~ '\d' OR p_new !~ '[^A-Za-z0-9]' THEN
    RAISE EXCEPTION 'Kata sandi minimal 8 karakter dan harus memuat huruf besar, huruf kecil, angka, dan simbol.' USING ERRCODE = 'TS400';
  END IF;
  IF p_new = p_current THEN
    RAISE EXCEPTION 'Kata sandi baru harus berbeda dari kata sandi lama.' USING ERRCODE = 'TS400';
  END IF;

  UPDATE users
  SET password_hash = crypt(p_new, gen_salt('bf', 10)),
      must_change_password = false,
      token_version = token_version + 1
  WHERE id = v_user.id
  RETURNING token_version INTO v_new_tv;

  -- Sesi lain milik pengguna ini menjadi tidak valid; sesi saat ini tetap berlaku.
  UPDATE app_sessions SET token_version = v_new_tv WHERE token = p_token;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'PASSWORD_CHANGED', 'user', v_user.id::text,
    'Pengguna "' || v_user.username || '" mengganti kata sandinya.', NULL, NULL, p_ip, p_ua);
  RETURN jsonb_build_object('changed', true);
END;
$fn$;

-- ============================================================================
-- DASHBOARD
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_dashboard(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e examiners%ROWTYPE; v_p participants%ROWTYPE;
  v_stats jsonb; v_summary jsonb; v_next jsonb;
  v_totals jsonb; v_completion numeric; v_perunit jsonb; v_monthly jsonb;
  v_perskill jsonb; v_recent jsonb; v_pstotal record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);

  IF v_ctx.role = 'peserta' THEN
    SELECT * INTO v_p FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
    IF v_p.id IS NULL THEN
      RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
    END IF;
    SELECT jsonb_build_object(
      'total', count(*),
      'belum_diuji', count(*) FILTER (WHERE status = 'belum_diuji'),
      'sedang_diuji', count(*) FILTER (WHERE status = 'sedang_diuji'),
      'selesai', count(*) FILTER (WHERE status = 'selesai'),
      'perlu_uji_ulang', count(*) FILTER (WHERE status = 'perlu_uji_ulang')) INTO v_stats
    FROM participant_skills WHERE participant_id = v_p.id;
    SELECT to_jsonb(x) INTO v_summary FROM (
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE final_status = 'kompeten')::int AS kompeten,
             count(*) FILTER (WHERE final_status = 'belum_kompeten')::int AS belum_kompeten,
             count(*) FILTER (WHERE final_status = 'perlu_uji_ulang')::int AS perlu_uji_ulang,
             COALESCE(round(avg(total_score), 2), 0) AS rata_rata
      FROM exam_results WHERE participant_id = v_p.id) x;
    SELECT to_jsonb(x) INTO v_next FROM (
      SELECT es.scheduled_date, es.scheduled_time, es.location, s.name AS skill_name, u2.full_name AS examiner_name
      FROM exam_schedules es
      JOIN participant_skills ps ON ps.id = es.participant_skill_id
      JOIN skills s ON s.id = ps.skill_id
      LEFT JOIN examiners e ON e.id = es.examiner_id
      LEFT JOIN users u2 ON u2.id = e.user_id
      WHERE ps.participant_id = v_p.id AND es.status = 'terjadwal' AND es.scheduled_date >= CURRENT_DATE
      ORDER BY es.scheduled_date ASC LIMIT 1) x;
    RETURN jsonb_build_object('role', 'peserta', 'skills', v_stats, 'summary', v_summary,
                              'next_schedule', v_next);
  ELSIF v_ctx.role = 'penguji' THEN
    SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
    IF v_e.id IS NULL THEN
      RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
    END IF;
    SELECT to_jsonb(x) INTO v_stats FROM (
      SELECT
        (SELECT count(DISTINCT participant_id)::int FROM examiner_assignments WHERE examiner_id = v_e.id) AS peserta_ditugaskan,
        (SELECT count(*)::int FROM participant_skills WHERE examiner_id = v_e.id AND status = 'sedang_diuji') AS sedang_diuji,
        (SELECT count(*)::int FROM participant_skills WHERE examiner_id = v_e.id AND status = 'belum_diuji') AS belum_diuji,
        (SELECT count(*)::int FROM participant_skills WHERE examiner_id = v_e.id AND status = 'selesai') AS selesai,
        (SELECT count(*)::int FROM exam_schedules es WHERE es.examiner_id = v_e.id AND es.status = 'terjadwal' AND es.scheduled_date >= CURRENT_DATE) AS jadwal_akan_datang,
        (SELECT count(*)::int FROM exam_results er WHERE er.examiner_id = v_e.id AND er.finalized_at >= date_trunc('month', CURRENT_DATE)) AS selesai_bulan_ini) x;
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.started_at DESC), '[]'::jsonb) INTO v_recent FROM (
      SELECT ea.total_score, ea.is_finalized, ea.finalized_at, s.name AS skill_name,
             u.full_name AS participant_name, ps.status AS skill_status, es2.started_at
      FROM exam_sessions es2
      JOIN exam_assessments ea ON ea.exam_session_id = es2.id
      JOIN participant_skills ps ON ps.id = es2.participant_skill_id
      JOIN skills s ON s.id = ps.skill_id
      JOIN participants p ON p.id = ps.participant_id
      JOIN users u ON u.id = p.user_id
      WHERE ps.examiner_id = v_e.id
      ORDER BY es2.started_at DESC LIMIT 8) x;
    RETURN jsonb_build_object('role', 'penguji', 'stats', v_stats, 'recent', v_recent);
  ELSE
    SELECT to_jsonb(x) INTO v_totals FROM (
      SELECT
        (SELECT count(*)::int FROM participants p JOIN users u ON u.id = p.user_id WHERE u.deleted_at IS NULL AND u.is_active) AS peserta_aktif,
        (SELECT count(*)::int FROM examiners e JOIN users u ON u.id = e.user_id WHERE u.deleted_at IS NULL AND u.is_active) AS penguji_aktif,
        (SELECT count(*)::int FROM skills WHERE deleted_at IS NULL AND is_active) AS skill_aktif,
        (SELECT count(*)::int FROM exam_results) AS total_hasil,
        (SELECT count(*)::int FROM exam_results WHERE final_status = 'kompeten') AS kompeten,
        (SELECT count(*)::int FROM exam_results WHERE final_status = 'belum_kompeten') AS belum_kompeten,
        (SELECT count(*)::int FROM exam_results WHERE final_status = 'perlu_uji_ulang') AS perlu_uji_ulang,
        (SELECT COALESCE(round(avg(total_score), 2), 0) FROM exam_results) AS rata_rata_skor) x;
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE status IN ('selesai','perlu_uji_ulang'))::int AS selesai
    INTO v_pstotal FROM participant_skills;
    v_completion := CASE WHEN v_pstotal.total > 0 THEN round(v_pstotal.selesai / v_pstotal.total::numeric * 1000, 1) / 10 ELSE 0 END;
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.total DESC), '[]'::jsonb) INTO v_perunit FROM (
      SELECT COALESCE(NULLIF(pp.work_unit,''),'(Belum diisi)') AS unit,
             count(er.id)::int AS total,
             count(*) FILTER (WHERE er.final_status = 'kompeten')::int AS kompeten,
             COALESCE(round(avg(er.total_score), 2), 0) AS rata_skor
      FROM exam_results er
      JOIN participants p ON p.id = er.participant_id
      LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
      GROUP BY 1 ORDER BY count(er.id) DESC LIMIT 8) x;
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.bulan), '[]'::jsonb) INTO v_monthly FROM (
      SELECT to_char(date_trunc('month', finalized_at), 'YYYY-MM') AS bulan,
             count(*)::int AS total,
             count(*) FILTER (WHERE final_status = 'kompeten')::int AS kompeten
      FROM exam_results
      WHERE finalized_at > now() - interval '6 months'
      GROUP BY 1 ORDER BY 1) x;
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.total DESC), '[]'::jsonb) INTO v_perskill FROM (
      SELECT s.name AS skill, count(er.id)::int AS total,
             count(*) FILTER (WHERE er.final_status = 'kompeten')::int AS kompeten
      FROM exam_results er JOIN skills s ON s.id = er.skill_id
      GROUP BY s.id, s.name ORDER BY count(er.id) DESC LIMIT 10) x;
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_recent FROM (
      SELECT a.action, a.description, a.created_at, u.full_name AS actor, u.username
      FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
      ORDER BY a.created_at DESC LIMIT 10) x;
    RETURN jsonb_build_object('role', 'superadmin', 'totals', v_totals, 'completion', v_completion,
      'charts', jsonb_build_object('per_unit', v_perunit, 'monthly', v_monthly, 'per_skill', v_perskill),
      'recent_activity', v_recent);
  END IF;
END;
$fn$;

-- ============================================================================
-- PESERTA
-- ============================================================================

-- Dashboard peserta.
CREATE OR REPLACE FUNCTION ts_participant_dashboard(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_p participants%ROWTYPE; v_prof record; v_stat jsonb;
  v_completeness int; v_next jsonb; v_results jsonb; v_summary jsonb;
  v_required text[] := ARRAY['full_name','nik','place_of_birth','date_of_birth','gender','profession','position','work_unit','phone','email'];
  v_filled int := 0; v_k text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['peserta']);
  SELECT * INTO v_p FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'belum_diuji', count(*) FILTER (WHERE status = 'belum_diuji'),
    'sedang_diuji', count(*) FILTER (WHERE status = 'sedang_diuji'),
    'selesai', count(*) FILTER (WHERE status = 'selesai'),
    'perlu_uji_ulang', count(*) FILTER (WHERE status = 'perlu_uji_ulang')) INTO v_stat
  FROM participant_skills WHERE participant_id = v_p.id;

  SELECT * INTO v_prof FROM participant_profiles WHERE participant_id = v_p.id;
  FOREACH v_k IN ARRAY v_required LOOP
    IF (to_jsonb(v_prof) ->> v_k) IS NOT NULL AND (to_jsonb(v_prof) ->> v_k) <> '' THEN
      v_filled := v_filled + 1;
    END IF;
  END LOOP;
  v_completeness := round(v_filled * 100.0 / array_length(v_required, 1));

  SELECT to_jsonb(x) INTO v_next FROM (
    SELECT es.scheduled_date, es.scheduled_time, es.location, s.name AS skill_name, u2.full_name AS examiner_name
    FROM exam_schedules es
    JOIN participant_skills ps ON ps.id = es.participant_skill_id
    JOIN skills s ON s.id = ps.skill_id
    LEFT JOIN examiners e ON e.id = es.examiner_id
    LEFT JOIN users u2 ON u2.id = e.user_id
    WHERE ps.participant_id = v_p.id AND es.status = 'terjadwal' AND es.scheduled_date >= CURRENT_DATE
    ORDER BY es.scheduled_date ASC LIMIT 1) x;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.finalized_at DESC NULLS LAST), '[]'::jsonb) INTO v_results FROM (
    SELECT er.total_score, er.final_status, er.finalized_at, s.name AS skill_name
    FROM exam_results er JOIN skills s ON s.id = er.skill_id
    WHERE er.participant_id = v_p.id ORDER BY er.finalized_at DESC NULLS LAST LIMIT 5) x;

  SELECT to_jsonb(x) INTO v_summary FROM (
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE final_status = 'kompeten')::int AS kompeten,
           count(*) FILTER (WHERE final_status = 'belum_kompeten')::int AS belum_kompeten,
           count(*) FILTER (WHERE final_status = 'perlu_uji_ulang')::int AS perlu_uji_ulang,
           COALESCE(round(avg(total_score), 2), 0) AS rata_rata
    FROM exam_results WHERE participant_id = v_p.id) x;

  RETURN jsonb_build_object(
    'profile', to_jsonb(v_prof) || jsonb_build_object(
      'avatar_url', _ts_avatar_url(v_prof.avatar_path),
      'employee_no', v_p.employee_no),
    'completeness', v_completeness,
    'skills', v_stat,
    'next_schedule', v_next,
    'recent_results', v_results,
    'summary', v_summary);
END;
$fn$;

-- Biodata saya (baca).
CREATE OR REPLACE FUNCTION ts_participant_profile(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_p participants%ROWTYPE; v_prof participant_profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['peserta']);
  SELECT * INTO v_p FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  SELECT * INTO v_prof FROM participant_profiles WHERE participant_id = v_p.id;
  RETURN jsonb_build_object('profile', to_jsonb(v_prof) || jsonb_build_object(
    'employee_no', v_p.employee_no,
    'avatar_url', _ts_avatar_url(v_prof.avatar_path)));
END;
$fn$;

-- Biodata saya (ubah) dengan validasi + audit perubahan.
CREATE OR REPLACE FUNCTION ts_participant_profile_update(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_p participants%ROWTYPE; v_old participant_profiles%ROWTYPE;
  v_prof participant_profiles%ROWTYPE; v_new jsonb; v_diff jsonb; v_nip text;
  v_missing text[] := ARRAY[]::text[]; v_k2 text; v_dob date;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['peserta']);
  SELECT * INTO v_p FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;

  v_new := jsonb_build_object(
    'nik',            CASE WHEN p_body ->> 'nik' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'nik'), 16) END,
    'full_name',      CASE WHEN p_body ->> 'full_name' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'full_name'), 150) END,
    'place_of_birth', CASE WHEN p_body ->> 'place_of_birth' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'place_of_birth'), 100) END,
    'date_of_birth',  CASE WHEN p_body ->> 'date_of_birth' IS NULL THEN NULL ELSE btrim(p_body ->> 'date_of_birth') END,
    'gender',         CASE WHEN p_body ->> 'gender' IS NULL THEN NULL ELSE upper(p_body ->> 'gender') END,
    'profession',     CASE WHEN p_body ->> 'profession' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'profession'), 100) END,
    'position',       CASE WHEN p_body ->> 'position' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'position'), 100) END,
    'work_unit',      CASE WHEN p_body ->> 'work_unit' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'work_unit'), 150) END,
    'phone',          CASE WHEN p_body ->> 'phone' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'phone'), 20) END,
    'email',          CASE WHEN p_body ->> 'email' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'email'), 150) END);

  IF p_body ? 'employee_no' THEN
    v_nip := CASE WHEN p_body ->> 'employee_no' IS NULL OR btrim(p_body ->> 'employee_no') = ''
                  THEN NULL ELSE left(btrim(p_body ->> 'employee_no'), 30) END;
  ELSE
    v_nip := '__UNSET__';
  END IF;

  FOREACH v_k2 IN ARRAY ARRAY['full_name','nik','place_of_birth','date_of_birth','gender','profession','position','work_unit','phone','email'] LOOP
    IF COALESCE(v_new ->> v_k2, '') = '' THEN
      v_missing := v_missing || v_k2;
    END IF;
  END LOOP;
  IF array_length(v_missing, 1) > 0 THEN
    RAISE EXCEPTION 'Kolom wajib belum lengkap: %', array_to_string(v_missing, ', ') USING ERRCODE = 'TS400';
  END IF;
  BEGIN
    v_dob := (v_new ->> 'date_of_birth')::date;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Tanggal lahir harus berformat YYYY-MM-DD.' USING ERRCODE = 'TS400';
  END;
  IF v_new ->> 'nik' !~ '^\d{16}$' THEN
    RAISE EXCEPTION 'NIK harus tepat 16 digit angka.' USING ERRCODE = 'TS400';
  END IF;
  IF v_new ->> 'date_of_birth' !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Tanggal lahir harus berformat YYYY-MM-DD.' USING ERRCODE = 'TS400';
  END IF;
  IF v_new ->> 'gender' NOT IN ('L','P') THEN
    RAISE EXCEPTION 'Jenis kelamin harus L atau P.' USING ERRCODE = 'TS400';
  END IF;
  IF v_new ->> 'phone' !~ '^\+?\d{8,16}$' THEN
    RAISE EXCEPTION 'Nomor HP tidak valid (8-16 digit, boleh diawali +).' USING ERRCODE = 'TS400';
  END IF;
  IF v_new ->> 'email' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Format email tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  IF v_nip <> '__UNSET__' AND v_nip IS NOT NULL AND v_nip !~ '^\d{8,18}$' THEN
    RAISE EXCEPTION 'NIP hanya boleh 8-18 digit angka (opsional).' USING ERRCODE = 'TS400';
  END IF;

  SELECT * INTO v_old FROM participant_profiles WHERE participant_id = v_p.id;

  UPDATE participant_profiles SET
    nik = v_new ->> 'nik', full_name = v_new ->> 'full_name',
    place_of_birth = v_new ->> 'place_of_birth',
    date_of_birth = (v_new ->> 'date_of_birth')::date,
    gender = v_new ->> 'gender', profession = v_new ->> 'profession',
    position = v_new ->> 'position', work_unit = v_new ->> 'work_unit',
    phone = v_new ->> 'phone', email = v_new ->> 'email'
  WHERE participant_id = v_p.id;

  UPDATE users SET full_name = v_new ->> 'full_name', email = v_new ->> 'email' WHERE id = v_ctx.user_id;
  IF v_nip <> '__UNSET__' THEN
    UPDATE participants SET employee_no = v_nip WHERE id = v_p.id;
  END IF;

  v_diff := _ts_json_diff(to_jsonb(v_old), v_new);
  IF v_diff <> '{}'::jsonb THEN
    PERFORM _ts_audit(v_ctx.user_id, 'peserta', 'BIODATA_UPDATED', 'participant_profile', v_p.id::text,
      'Biodata peserta "' || v_ctx.username || '" diperbarui (' ||
      array_to_string(ARRAY(SELECT jsonb_object_keys(v_diff)), ', ') || ').',
      v_diff, v_new, p_ip, p_ua);
  END IF;

  SELECT * INTO v_prof FROM participant_profiles WHERE participant_id = v_p.id;
  RETURN jsonb_build_object('profile', to_jsonb(v_prof) || jsonb_build_object(
    'employee_no', CASE WHEN v_nip = '__UNSET__' THEN v_p.employee_no ELSE v_nip END,
    'avatar_url', _ts_avatar_url(v_prof.avatar_path)));
END;
$fn$;
-- ============================================================================
-- PESERTA (lanjutan): daftar skill & hasil ujian
-- ============================================================================

-- Daftar skill milik peserta (read-only).
CREATE OR REPLACE FUNCTION ts_participant_skills(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_p participants%ROWTYPE; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['peserta']);
  SELECT * INTO v_p FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.assigned_at DESC), '[]'::jsonb) INTO v_rows FROM (
    SELECT ps.id, ps.status, ps.assigned_at,
           s.id AS skill_id, s.code AS skill_code, s.name AS skill_name, s.category, s.description,
           u2.full_name AS examiner_name,
           es.scheduled_date, es.scheduled_time, es.location, es.status AS schedule_status
    FROM participant_skills ps
    JOIN skills s ON s.id = ps.skill_id
    LEFT JOIN examiners e ON e.id = ps.examiner_id
    LEFT JOIN users u2 ON u2.id = e.user_id
    LEFT JOIN exam_schedules es ON es.participant_skill_id = ps.id
    WHERE ps.participant_id = v_p.id
    ORDER BY ps.assigned_at DESC) x;
  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- Hasil ujian milik peserta + komponen nilai.
CREATE OR REPLACE FUNCTION ts_participant_results(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_p participants%ROWTYPE; v_rows jsonb; v_ids uuid[]; v_details jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['peserta']);
  SELECT * INTO v_p FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;

  SELECT COALESCE(array_agg(er.assessment_id) FILTER (WHERE er.assessment_id IS NOT NULL), ARRAY[]::uuid[])
  INTO v_ids
  FROM exam_results er WHERE er.participant_id = v_p.id;

  IF array_length(v_ids, 1) > 0 THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_details FROM (
      SELECT assessment_id, competency_name, score, max_score, weight
      FROM assessment_details WHERE assessment_id = ANY(v_ids) ORDER BY competency_name) x;
  ELSE
    v_details := '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> 'finalized_at' DESC NULLS LAST), '[]'::jsonb) INTO v_rows FROM (
    SELECT er.id, er.total_score, er.passing_standard, er.final_status, er.examiner_notes,
           er.is_locked, er.correction_count, er.finalized_at,
           s.name AS skill_name, s.category AS skill_category, s.code AS skill_code,
           u2.full_name AS examiner_name, er.assessment_id,
           to_jsonb(v_details) AS all_details
    FROM exam_results er
    JOIN skills s ON s.id = er.skill_id
    LEFT JOIN examiners e ON e.id = er.examiner_id
    LEFT JOIN users u2 ON u2.id = e.user_id
    WHERE er.participant_id = v_p.id
    ORDER BY er.finalized_at DESC NULLS LAST) q,
    LATERAL (
      SELECT to_jsonb(q) || jsonb_build_object('components',
        COALESCE((SELECT jsonb_agg(d) FROM jsonb_array_elements(q.all_details) d
                  WHERE d ->> 'assessment_id' = q.assessment_id::text), '[]'::jsonb)
      ) AS rowj
    ) l;

  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- ============================================================================
-- PESERTA (Superadmin): daftar & detail
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_participants_list(p_token uuid, p_q text, p_unit text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));
  SELECT count(*)::int INTO v_total
  FROM participants p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
  WHERE u.deleted_at IS NULL
    AND (p_q IS NULL OR p_q = '' OR lower(u.username) LIKE '%' || lower(p_q) || '%'
         OR lower(u.full_name) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(pp.nik,'')) LIKE '%' || lower(p_q) || '%')
    AND (p_unit IS NULL OR p_unit = '' OR lower(COALESCE(pp.work_unit,'')) LIKE '%' || lower(p_unit) || '%');
  SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> 'full_name'), '[]'::jsonb) INTO v_rows FROM (
    SELECT p.id, u.username, u.full_name, u.email, u.is_active, p.employee_no,
           pp.nik, pp.profession, pp.position, pp.work_unit, pp.avatar_path,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.participant_id = p.id) AS skill_count,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status = 'selesai') AS skill_selesai
    FROM participants p
    JOIN users u ON u.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    WHERE u.deleted_at IS NULL
      AND (p_q IS NULL OR p_q = '' OR lower(u.username) LIKE '%' || lower(p_q) || '%'
           OR lower(u.full_name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(pp.nik,'')) LIKE '%' || lower(p_q) || '%')
      AND (p_unit IS NULL OR p_unit = '' OR lower(COALESCE(pp.work_unit,'')) LIKE '%' || lower(p_unit) || '%')
    ORDER BY u.full_name
    LIMIT v_per OFFSET (v_page - 1) * v_per) q,
    LATERAL (SELECT to_jsonb(q) || jsonb_build_object('avatar_url', _ts_avatar_url(q.avatar_path)) AS rowj) l;
  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_participant_detail(p_token uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_p record; v_prof participant_profiles%ROWTYPE;
        v_skills jsonb; v_results jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT p.*, u.username, u.email AS user_email, u.is_active, u.full_name AS account_name
  INTO v_p
  FROM participants p JOIN users u ON u.id = p.user_id
  WHERE p.id = p_id AND u.deleted_at IS NULL;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Peserta tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT * INTO v_prof FROM participant_profiles WHERE participant_id = v_p.id;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.assigned_at DESC), '[]'::jsonb) INTO v_skills FROM (
    SELECT ps.id, ps.status, ps.assigned_at, s.name AS skill_name, s.category,
           u2.full_name AS examiner_name, es.scheduled_date, es.status AS schedule_status
    FROM participant_skills ps
    JOIN skills s ON s.id = ps.skill_id
    LEFT JOIN examiners e ON e.id = ps.examiner_id
    LEFT JOIN users u2 ON u2.id = e.user_id
    LEFT JOIN exam_schedules es ON es.participant_skill_id = ps.id
    WHERE ps.participant_id = v_p.id ORDER BY ps.assigned_at DESC) x;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.finalized_at DESC), '[]'::jsonb) INTO v_results FROM (
    SELECT er.total_score, er.final_status, er.finalized_at, s.name AS skill_name
    FROM exam_results er JOIN skills s ON s.id = er.skill_id
    WHERE er.participant_id = v_p.id ORDER BY er.finalized_at DESC) x;
  RETURN jsonb_build_object(
    'participant', to_jsonb(v_p) || jsonb_build_object('avatar_url', _ts_avatar_url(v_prof.avatar_path)),
    'profile', to_jsonb(v_prof), 'skills', v_skills, 'results', v_results);
END;
$fn$;

-- ============================================================================
-- PENGUJI
-- ============================================================================

-- Daftar peserta uji yang DITUGASKAN kepada penguji ini.
CREATE OR REPLACE FUNCTION ts_examiner_participants(p_token uuid, p_q text, p_status text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));

  SELECT count(DISTINCT p.id)::int INTO v_total
  FROM examiner_assignments ea
  JOIN participants p ON p.id = ea.participant_id
  JOIN users u ON u.id = p.user_id
  LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
  WHERE ea.examiner_id = v_e.id AND u.deleted_at IS NULL
    AND (p_q IS NULL OR p_q = '' OR lower(u.full_name) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(pp.nik,'')) LIKE '%' || lower(p_q) || '%'
         OR lower(u.username) LIKE '%' || lower(p_q) || '%')
    AND (p_status IS NULL OR p_status = '' OR p_status = 'x'
         OR (p_status = 'berjalan' AND EXISTS (SELECT 1 FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status IN ('belum_diuji','sedang_diuji')))
         OR (p_status = 'selesai' AND EXISTS (SELECT 1 FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status = 'selesai')
             AND NOT EXISTS (SELECT 1 FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status IN ('belum_diuji','sedang_diuji'))));

  SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> 'full_name'), '[]'::jsonb) INTO v_rows FROM (
    SELECT p.id, u.full_name, u.username, pp.nik, pp.profession, pp.position, pp.work_unit,
           pp.avatar_path,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.participant_id = p.id) AS total_skill,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status = 'selesai') AS selesai,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status = 'sedang_diuji') AS berjalan
    FROM examiner_assignments ea
    JOIN participants p ON p.id = ea.participant_id
    JOIN users u ON u.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    WHERE ea.examiner_id = v_e.id AND u.deleted_at IS NULL
      AND (p_q IS NULL OR p_q = '' OR lower(u.full_name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(pp.nik,'')) LIKE '%' || lower(p_q) || '%'
           OR lower(u.username) LIKE '%' || lower(p_q) || '%')
      AND (p_status IS NULL OR p_status = '' OR p_status = 'x'
           OR (p_status = 'berjalan' AND EXISTS (SELECT 1 FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status IN ('belum_diuji','sedang_diuji')))
           OR (p_status = 'selesai' AND EXISTS (SELECT 1 FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status = 'selesai')
               AND NOT EXISTS (SELECT 1 FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.status IN ('belum_diuji','sedang_diuji'))))
    ORDER BY u.full_name
    LIMIT v_per OFFSET (v_page - 1) * v_per) q,
    LATERAL (SELECT to_jsonb(q) || jsonb_build_object('avatar_url', _ts_avatar_url(q.avatar_path)) AS rowj) l;
  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

-- Detail peserta uji (hanya yang ditugaskan).
CREATE OR REPLACE FUNCTION ts_examiner_participant(p_token uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_p record;
        v_skills jsonb; v_history jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  IF NOT _ts_assert_assigned(v_e.id, p_id) THEN
    RAISE EXCEPTION 'Peserta ini tidak ditugaskan kepada Anda.' USING ERRCODE = 'TS403';
  END IF;
  SELECT p.id, p.employee_no, u.full_name, u.username, u.email,
         pp.nik, pp.place_of_birth, pp.date_of_birth, pp.gender, pp.profession,
         pp.position, pp.work_unit, pp.phone, pp.avatar_path
  INTO v_p
  FROM participants p JOIN users u ON u.id = p.user_id
  LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
  WHERE p.id = p_id;
  IF v_p.id IS NULL THEN
    RAISE EXCEPTION 'Peserta tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.assigned_at DESC), '[]'::jsonb) INTO v_skills FROM (
    SELECT ps.id, ps.status, ps.assigned_at, s.name AS skill_name, s.category, s.id AS skill_id,
           es.scheduled_date, es.scheduled_time, es.location, es.status AS schedule_status
    FROM participant_skills ps
    JOIN skills s ON s.id = ps.skill_id
    LEFT JOIN exam_schedules es ON es.participant_skill_id = ps.id
    WHERE ps.participant_id = p_id AND (ps.examiner_id = v_e.id OR v_e.id IS NULL)
    ORDER BY ps.assigned_at DESC) x;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.started_at DESC), '[]'::jsonb) INTO v_history FROM (
    SELECT ea.id, ea.total_score, ea.is_finalized, ea.finalized_at, ea.recommendation,
           s.name AS skill_name, es2.started_at
    FROM exam_sessions es2
    JOIN exam_assessments ea ON ea.exam_session_id = es2.id
    JOIN participant_skills ps ON ps.id = es2.participant_skill_id
    JOIN skills s ON s.id = ps.skill_id
    WHERE es2.participant_skill_id IN (SELECT id FROM participant_skills WHERE participant_id = p_id)
      AND (ps.examiner_id = v_e.id OR v_e.id IS NULL)
    ORDER BY es2.started_at DESC) x;
  RETURN jsonb_build_object(
    'participant', to_jsonb(v_p) || jsonb_build_object('avatar_url', _ts_avatar_url(v_p.avatar_path)),
    'skills', v_skills, 'history', v_history);
END;
$fn$;

-- Penetapan skill + jadwal (dapat mengaktifkan kembali perlu_uji_ulang).
CREATE OR REPLACE FUNCTION ts_examiner_penetapan(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e examiners%ROWTYPE; v_pid uuid; v_items jsonb;
  v_participant record; v_created jsonb := '[]'::jsonb; v_skipped jsonb := '[]'::jsonb;
  v_item jsonb; v_sid uuid; v_date text; v_time text; v_location text; v_notes text;
  v_skill record; v_existing record; v_ps_id uuid; v_count_created int := 0;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  v_pid := (p_body ->> 'participant_id')::uuid;
  IF jsonb_typeof(p_body -> 'items') = 'array' THEN v_items := p_body -> 'items'; ELSE v_items := '[]'::jsonb; END IF;
  IF v_pid IS NULL THEN
    RAISE EXCEPTION 'Peserta wajib dipilih.' USING ERRCODE = 'TS400';
  END IF;
  IF jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu skill untuk ditetapkan.' USING ERRCODE = 'TS400';
  END IF;
  IF NOT _ts_assert_assigned(v_e.id, v_pid) THEN
    RAISE EXCEPTION 'Peserta ini tidak ditugaskan kepada Anda.' USING ERRCODE = 'TS403';
  END IF;
  SELECT p.id, u.full_name INTO v_participant
  FROM participants p JOIN users u ON u.id = p.user_id
  WHERE p.id = v_pid AND u.deleted_at IS NULL;
  IF v_participant.id IS NULL THEN
    RAISE EXCEPTION 'Peserta tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items) LOOP
    v_sid := NULLIF(v_item ->> 'skill_id', '');
    IF v_sid IS NULL THEN
      v_skipped := v_skipped || jsonb_build_object('skill_id', v_item ->> 'skill_id', 'reason', 'skill_id kosong');
      CONTINUE;
    END IF;
    BEGIN
      v_date := btrim(COALESCE(v_item ->> 'scheduled_date', ''));
      IF v_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RAISE EXCEPTION 'Tanggal ujian harus berformat YYYY-MM-DD untuk setiap skill.' USING ERRCODE = 'TS400';
      END IF;
      BEGIN
        v_date := v_date::date::text;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Tanggal ujian harus berformat YYYY-MM-DD untuk setiap skill.' USING ERRCODE = 'TS400';
      END;
      v_time := CASE WHEN v_item ->> 'scheduled_time' IS NULL OR btrim(v_item ->> 'scheduled_time') = '' THEN NULL
                     ELSE btrim(v_item ->> 'scheduled_time') END;
      IF v_time IS NOT NULL AND v_time !~ '^\d{2}:\d{2}(:\d{2})?$' THEN
        RAISE EXCEPTION 'Format jam tidak valid (HH:MM).' USING ERRCODE = 'TS400';
      END IF;
      v_location := CASE WHEN v_item ->> 'location' IS NULL THEN NULL ELSE left(btrim(v_item ->> 'location'), 150) END;
      v_notes    := CASE WHEN v_item ->> 'notes' IS NULL THEN NULL ELSE left(btrim(v_item ->> 'notes'), 500) END;

      SELECT id, name INTO v_skill FROM skills WHERE id = v_sid AND deleted_at IS NULL AND is_active;
      IF v_skill.id IS NULL THEN
        v_skipped := v_skipped || jsonb_build_object('skill_id', v_sid, 'reason', 'Skill tidak ditemukan atau tidak aktif');
        CONTINUE;
      END IF;

      SELECT id, status INTO v_existing FROM participant_skills
      WHERE participant_id = v_pid AND skill_id = v_sid;

      v_ps_id := NULL;
      IF v_existing.id IS NULL THEN
        INSERT INTO participant_skills (participant_id, skill_id, examiner_id, status, assigned_at)
        VALUES (v_pid, v_sid, v_e.id, 'belum_diuji', now())
        RETURNING id INTO v_ps_id;
        INSERT INTO exam_schedules (participant_skill_id, examiner_id, scheduled_date, scheduled_time, location, notes, status)
        VALUES (v_ps_id, v_e.id, v_date::date, v_time::time, v_location, v_notes, 'terjadwal');
      ELSIF v_existing.status = 'perlu_uji_ulang' THEN
        UPDATE participant_skills SET status = 'belum_diuji', examiner_id = v_e.id, assigned_at = now()
        WHERE id = v_existing.id
        RETURNING id INTO v_ps_id;
        INSERT INTO exam_schedules (participant_skill_id, examiner_id, scheduled_date, scheduled_time, location, notes, status)
        VALUES (v_existing.id, v_e.id, v_date::date, v_time::time, v_location, v_notes, 'terjadwal')
        ON CONFLICT (participant_skill_id) DO UPDATE
        SET examiner_id = EXCLUDED.examiner_id, scheduled_date = EXCLUDED.scheduled_date,
            scheduled_time = EXCLUDED.scheduled_time, location = EXCLUDED.location,
            notes = EXCLUDED.notes, status = 'terjadwal';
        v_ps_id := v_existing.id;
      END IF;

      IF v_ps_id IS NOT NULL THEN
        PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'SKILL_ASSIGNED', 'participant_skill', v_ps_id::text,
          'Penguji menetapkan skill "' || v_skill.name || '" untuk peserta "' || v_participant.full_name || '" (jadwal ' || v_date || ').',
          NULL, jsonb_build_object('participant_id', v_pid, 'skill_id', v_sid, 'scheduled_date', v_date, 'location', v_location),
          p_ip, p_ua);
        v_created := v_created || jsonb_build_object('skill_id', v_sid, 'skill_name', v_skill.name, 'participant_skill_id', v_ps_id);
        v_count_created := v_count_created + 1;
      ELSE
        v_skipped := v_skipped || jsonb_build_object('skill_id', v_sid, 'reason', 'Skill sudah ditetapkan dan belum memerlukan uji ulang');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      IF SQLSTATE LIKE 'TS%' THEN RAISE; END IF;
      v_skipped := v_skipped || jsonb_build_object('skill_id', v_sid, 'reason', 'Gagal menyimpan: ' || SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object('created', v_created, 'skipped', v_skipped,
    'message', v_count_created || ' skill ditetapkan, ' || jsonb_array_length(v_skipped) || ' dilewati.');
END;
$fn$;

-- Ubah jadwal penetapan (sebelum ujian selesai).
CREATE OR REPLACE FUNCTION ts_examiner_penetapan_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_ps record;
        v_date text; v_time text; v_location text; v_notes text; v_sets text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  SELECT ps.id, ps.status, ps.participant_id, s.name AS skill_name, u.full_name AS participant_name
  INTO v_ps
  FROM participant_skills ps
  JOIN skills s ON s.id = ps.skill_id
  JOIN participants p ON p.id = ps.participant_id
  JOIN users u ON u.id = p.user_id
  WHERE ps.id = p_id AND ps.examiner_id = v_e.id;
  IF v_ps.id IS NULL THEN
    RAISE EXCEPTION 'Penetapan skill tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF v_ps.status NOT IN ('belum_diuji','sedang_diuji') THEN
    RAISE EXCEPTION 'Jadwal hanya dapat diubah sebelum ujian selesai.' USING ERRCODE = 'TS409';
  END IF;

  IF p_body ? 'scheduled_date' THEN
    v_date := btrim(COALESCE(p_body ->> 'scheduled_date', ''));
    IF v_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RAISE EXCEPTION 'Tanggal ujian harus berformat YYYY-MM-DD.' USING ERRCODE = 'TS400';
    END IF;
    BEGIN
      v_date := v_date::date::text;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Tanggal ujian harus berformat YYYY-MM-DD.' USING ERRCODE = 'TS400';
    END;
    v_sets := v_sets || format('scheduled_date = %L::date', v_date);
  END IF;
  IF p_body ? 'scheduled_time' THEN
    v_time := CASE WHEN btrim(COALESCE(p_body ->> 'scheduled_time','')) = '' THEN NULL ELSE btrim(p_body ->> 'scheduled_time') END;
    IF v_time IS NOT NULL AND v_time !~ '^\d{2}:\d{2}(:\d{2})?$' THEN
      RAISE EXCEPTION 'Format jam tidak valid (HH:MM).' USING ERRCODE = 'TS400';
    END IF;
    v_sets := v_sets || format('scheduled_time = %L::time', v_time);
  END IF;
  IF p_body ? 'location' THEN
    v_location := CASE WHEN btrim(COALESCE(p_body ->> 'location','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'location'), 150) END;
    v_sets := v_sets || format('location = %L', v_location);
  END IF;
  IF p_body ? 'notes' THEN
    v_notes := CASE WHEN btrim(COALESCE(p_body ->> 'notes','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'notes'), 500) END;
    v_sets := v_sets || format('notes = %L', v_notes);
  END IF;

  IF array_length(v_sets, 1) > 0 THEN
    EXECUTE 'UPDATE exam_schedules SET ' || array_to_string(v_sets, ', ') ||
            ' WHERE participant_skill_id = ' || quote_literal(p_id);
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'SCHEDULE_UPDATED', 'participant_skill', v_ps.id::text,
    'Penguji mengubah jadwal skill "' || v_ps.skill_name || '" untuk peserta "' || v_ps.participant_name || '".',
    NULL, p_body, p_ip, p_ua);
  RETURN jsonb_build_object('updated', true);
END;
$fn$;

-- Master kompetensi (read-only); bila skill_id diisi => komponen skill tersebut.
CREATE OR REPLACE FUNCTION ts_examiner_competencies(p_token uuid, p_skill_id uuid, p_q text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_rows jsonb; v_skill jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji', 'superadmin']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  IF p_skill_id IS NOT NULL AND p_skill_id::text <> '' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no NULLS LAST, x.name), '[]'::jsonb) INTO v_rows FROM (
      SELECT sc.id AS skill_competency_id, sc.weight, sc.max_score, sc.order_no,
             c.id, c.code, c.name, c.description,
             (SELECT json_agg(json_build_object('id', i.id, 'name', i.name, 'expected', i.expected, 'order_no', i.order_no) ORDER BY i.order_no)
                FROM competency_indicators i WHERE i.competency_id = c.id) AS indicators
      FROM skill_competencies sc
      JOIN competencies c ON c.id = sc.competency_id AND c.deleted_at IS NULL
      WHERE sc.skill_id = p_skill_id
      ORDER BY sc.order_no NULLS LAST, c.name) x;
    SELECT to_jsonb(s) INTO v_skill FROM skills s WHERE s.id = p_skill_id AND s.deleted_at IS NULL;
    RETURN jsonb_build_object('skill', v_skill, 'data', v_rows);
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.name), '[]'::jsonb) INTO v_rows FROM (
    SELECT c.id, c.code, c.name, c.description,
           (SELECT count(*)::int FROM competency_indicators i WHERE i.competency_id = c.id) AS indicator_count
    FROM competencies c
    WHERE c.deleted_at IS NULL
      AND (p_q IS NULL OR p_q = '' OR lower(c.name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(c.code,'')) LIKE '%' || lower(p_q) || '%')
    ORDER BY c.name LIMIT 200) x;
  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- Jadwal milik penguji.
CREATE OR REPLACE FUNCTION ts_examiner_schedules(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.scheduled_date DESC), '[]'::jsonb) INTO v_rows FROM (
    SELECT es.id, es.scheduled_date, es.scheduled_time, es.location, es.status AS schedule_status,
           ps.id AS participant_skill_id, ps.status AS skill_status,
           s.name AS skill_name, u.full_name AS participant_name, pp.nik
    FROM exam_schedules es
    JOIN participant_skills ps ON ps.id = es.participant_skill_id
    JOIN skills s ON s.id = ps.skill_id
    JOIN participants p ON p.id = ps.participant_id
    JOIN users u ON u.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    WHERE ps.examiner_id = v_e.id
    ORDER BY es.scheduled_date DESC) x;
  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- Antrian penilaian penguji.
CREATE OR REPLACE FUNCTION ts_examiner_queue(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY COALESCE(x.scheduled_date, CURRENT_DATE), x.participant_name), '[]'::jsonb) INTO v_rows FROM (
    SELECT ps.id, ps.status, ps.assigned_at,
           s.name AS skill_name, s.category, s.id AS skill_id,
           u.full_name AS participant_name, pp.nik, pp.work_unit,
           es.scheduled_date, es.location,
           (SELECT ea.correction_authorized FROM exam_sessions es2
             JOIN exam_assessments ea ON ea.exam_session_id = es2.id
             WHERE es2.participant_skill_id = ps.id ORDER BY es2.started_at DESC LIMIT 1) AS correction_authorized,
           (SELECT ea.is_finalized FROM exam_sessions es2
             JOIN exam_assessments ea ON ea.exam_session_id = es2.id
             WHERE es2.participant_skill_id = ps.id ORDER BY es2.started_at DESC LIMIT 1) AS is_finalized
    FROM participant_skills ps
    JOIN skills s ON s.id = ps.skill_id
    JOIN participants p ON p.id = ps.participant_id
    JOIN users u ON u.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    LEFT JOIN exam_schedules es ON es.participant_skill_id = ps.id
    WHERE ps.examiner_id = v_e.id
      AND (ps.status IN ('belum_diuji', 'sedang_diuji', 'perlu_uji_ulang')
           OR EXISTS (SELECT 1 FROM exam_sessions es3 JOIN exam_assessments ea3 ON ea3.exam_session_id = es3.id
                      WHERE es3.participant_skill_id = ps.id AND ea3.correction_authorized))
    ORDER BY COALESCE(es.scheduled_date, CURRENT_DATE), u.full_name) x;
  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- ============================================================================
-- PENILAIAN (PENGUJI)
-- ============================================================================

-- Lembar penilaian.
CREATE OR REPLACE FUNCTION ts_assessment_get(p_token uuid, p_ps_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_ps record; v_participant record;
        v_components jsonb; v_comp_ids uuid[]; v_indicators jsonb; v_ind_by_comp jsonb;
        v_session exam_sessions%ROWTYPE; v_assessment exam_assessments%ROWTYPE;
        v_details jsonb; v_schedule exam_schedules%ROWTYPE; v_weight_total numeric := 0;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  IF p_ps_id IS NULL THEN
    RAISE EXCEPTION 'participant_skill_id wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  SELECT ps.*, s.name AS skill_name, s.code AS skill_code, s.category, s.description AS skill_description,
         s.passing_standard
  INTO v_ps
  FROM participant_skills ps JOIN skills s ON s.id = ps.skill_id
  WHERE ps.id = p_ps_id AND ps.examiner_id = v_e.id;
  IF v_ps.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan skill tidak ditemukan atau bukan tanggung jawab Anda.' USING ERRCODE = 'TS404';
  END IF;

  SELECT p.id, p.employee_no, u.full_name, pp.nik, pp.place_of_birth, pp.date_of_birth, pp.gender,
         pp.profession, pp.position, pp.work_unit, pp.phone, pp.avatar_path
  INTO v_participant
  FROM participants p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
  WHERE p.id = v_ps.participant_id;
  IF v_participant.id IS NOT NULL AND NOT _ts_assert_assigned(v_e.id, v_ps.participant_id) THEN
    RAISE EXCEPTION 'Peserta tidak ditugaskan kepada Anda.' USING ERRCODE = 'TS403';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no NULLS LAST, x.competency_name), '[]'::jsonb) INTO v_components FROM (
    SELECT sc.id AS skill_competency_id, sc.weight, sc.max_score, sc.order_no,
           c.id AS competency_id, c.code AS competency_code, c.name AS competency_name, c.description
    FROM skill_competencies sc
    JOIN competencies c ON c.id = sc.competency_id AND c.deleted_at IS NULL
    WHERE sc.skill_id = v_ps.skill_id
    ORDER BY sc.order_no NULLS LAST, c.name) x;
  SELECT COALESCE(array_agg((x ->> 'competency_id')::uuid) FILTER (WHERE x ->> 'competency_id' IS NOT NULL), ARRAY[]::uuid[])
  INTO v_comp_ids FROM jsonb_array_elements(v_components) x;

  IF array_length(v_comp_ids, 1) > 0 THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no, x.created_at), '[]'::jsonb) INTO v_indicators FROM (
      SELECT i.* FROM competency_indicators i WHERE i.competency_id = ANY(v_comp_ids)
      ORDER BY i.order_no, i.created_at) x;
  ELSE
    v_indicators := '[]'::jsonb;
  END IF;
  SELECT COALESCE(jsonb_object_agg(k ->> 'competency_id', agg), '{}'::jsonb) INTO v_ind_by_comp
  FROM jsonb_array_elements(v_indicators) k,
       LATERAL (SELECT jsonb_agg(e) AS agg FROM jsonb_array_elements(v_indicators) e
                WHERE e ->> 'competency_id' = k ->> 'competency_id') l;

  SELECT * INTO v_session FROM exam_sessions WHERE participant_skill_id = v_ps.id ORDER BY started_at DESC LIMIT 1;
  v_details := '[]'::jsonb;
  IF v_session.id IS NOT NULL THEN
    SELECT * INTO v_assessment FROM exam_assessments WHERE exam_session_id = v_session.id;
    IF v_assessment.id IS NOT NULL THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_details FROM (
        SELECT ad.*, sc.competency_id FROM assessment_details ad
        JOIN skill_competencies sc ON sc.id = ad.skill_competency_id
        WHERE ad.assessment_id = v_assessment.id) x;
    END IF;
  END IF;
  SELECT * INTO v_schedule FROM exam_schedules WHERE participant_skill_id = v_ps.id;

  SELECT COALESCE(sum(weight), 0) INTO v_weight_total FROM skill_competencies WHERE skill_id = v_ps.skill_id;

  RETURN jsonb_build_object(
    'participant_skill', jsonb_build_object(
      'id', v_ps.id, 'status', v_ps.status, 'assigned_at', v_ps.assigned_at,
      'skill_name', v_ps.skill_name, 'skill_code', v_ps.skill_code, 'category', v_ps.category,
      'skill_description', v_ps.skill_description,
      'passing_standard', v_ps.passing_standard),
    'participant', to_jsonb(v_participant) || jsonb_build_object(
      'avatar_url', CASE WHEN v_participant.avatar_path IS NULL THEN NULL
                         WHEN v_participant.avatar_path LIKE 'http%' THEN v_participant.avatar_path
                         ELSE '/api/blob/' || substring(v_participant.avatar_path from 4) END),
    'schedule', CASE WHEN v_schedule.id IS NULL THEN NULL ELSE to_jsonb(v_schedule) END,
    'session', CASE WHEN v_session.id IS NULL THEN NULL ELSE to_jsonb(v_session) END,
    'assessment', CASE WHEN v_assessment.id IS NULL THEN NULL ELSE to_jsonb(v_assessment) END,
    'details', v_details,
    'components', v_components,
    'indicators_by_competency', v_ind_by_comp,
    'weight_total', round(v_weight_total, 2));
END;
$fn$;

-- Mulai sesi ujian.
CREATE OR REPLACE FUNCTION ts_assessment_start(p_token uuid, p_ps_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_e examiners%ROWTYPE; v_ps record; v_session exam_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  SELECT ps.*, s.name AS skill_name, u.full_name AS participant_name
  INTO v_ps
  FROM participant_skills ps
  JOIN skills s ON s.id = ps.skill_id
  JOIN participants p ON p.id = ps.participant_id
  JOIN users u ON u.id = p.user_id
  WHERE ps.id = p_ps_id AND ps.examiner_id = v_e.id;
  IF v_ps.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan skill tidak ditemukan atau bukan tanggung jawab Anda.' USING ERRCODE = 'TS404';
  END IF;
  IF v_ps.status = 'selesai' THEN
    RAISE EXCEPTION 'Ujian untuk skill ini sudah selesai. Koreksi memerlukan otorisasi Superadmin.' USING ERRCODE = 'TS409';
  END IF;

  SELECT * INTO v_session FROM exam_sessions WHERE participant_skill_id = v_ps.id AND status = 'berlangsung';
  IF v_session.id IS NULL THEN
    INSERT INTO exam_sessions (participant_skill_id, examiner_id, status)
    VALUES (v_ps.id, v_e.id, 'berlangsung')
    RETURNING * INTO v_session;
  END IF;
  UPDATE participant_skills SET status = 'sedang_diuji' WHERE id = v_ps.id;
  UPDATE exam_schedules SET status = 'berlangsung' WHERE participant_skill_id = v_ps.id AND status = 'terjadwal';
  -- Pastikan lembar penilaian tersedia segera setelah sesi dimulai (baris
  -- exam_assessments; tetap dipertahankan bila sudah ada saat mode koreksi).
  INSERT INTO exam_assessments (exam_session_id, examiner_id)
  VALUES (v_session.id, v_e.id)
  ON CONFLICT (exam_session_id) DO NOTHING;

  PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'EXAM_STARTED', 'exam_session', v_session.id::text,
    'Penguji memulai sesi ujian skill "' || v_ps.skill_name || '" untuk peserta "' || v_ps.participant_name || '".',
    NULL, jsonb_build_object('participant_skill_id', v_ps.id), p_ip, p_ua);
  RETURN jsonb_build_object('session', to_jsonb(v_session));
END;
$fn$;

-- Simpan draf nilai (semua komponen wajib; skor 0..max).
CREATE OR REPLACE FUNCTION ts_assessment_save_draft(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e examiners%ROWTYPE; v_a record; v_components jsonb;
  v_comp jsonb; v_detail jsonb; v_row jsonb; v_rows jsonb := '[]'::jsonb;
  v_provisional numeric := 0; v_checklist jsonb; v_recommendation text; v_notes text;
  v_score numeric;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;

  SELECT ea.*, es.participant_skill_id, es.id AS session_id, es.status AS session_status,
         ps.examiner_id, ps.status AS ps_status, ps.participant_id, ps.skill_id
  INTO v_a
  FROM exam_assessments ea
  JOIN exam_sessions es ON es.id = ea.exam_session_id
  JOIN participant_skills ps ON ps.id = es.participant_skill_id
  WHERE ea.id = p_id;
  IF v_a.id IS NULL OR v_a.examiner_id <> v_e.id THEN
    RAISE EXCEPTION 'Lembar penilaian tidak ditemukan atau bukan milik Anda.' USING ERRCODE = 'TS404';
  END IF;
  IF v_a.is_finalized AND NOT v_a.correction_authorized THEN
    RAISE EXCEPTION 'Nilai sudah difinalisasi dan terkunci. Koreksi memerlukan otorisasi Superadmin.' USING ERRCODE = 'TS423';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_components FROM (
    SELECT sc.id, sc.weight, sc.max_score, c.name AS competency_name
    FROM skill_competencies sc JOIN competencies c ON c.id = sc.competency_id
    WHERE sc.skill_id = v_a.skill_id) x;

  v_recommendation := NULLIF(btrim(COALESCE(p_body ->> 'recommendation', '')), '');
  IF v_recommendation IS NOT NULL AND v_recommendation NOT IN ('kompeten','belum_kompeten','perlu_uji_ulang') THEN
    RAISE EXCEPTION 'Rekomendasi hasil tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  v_notes := CASE WHEN p_body ->> 'examiner_notes' IS NULL THEN NULL ELSE left(p_body ->> 'examiner_notes', 2000) END;
  IF jsonb_typeof(COALESCE(p_body -> 'checklist', '[]'::jsonb)) = 'array'
     AND p_body -> 'checklist' IS NOT NULL THEN
    SELECT jsonb_agg(e) INTO v_checklist
    FROM jsonb_array_elements(p_body -> 'checklist') e
    WHERE e#>>'{}' ~ '^[0-9a-fA-F-]{36}$';
    v_checklist := COALESCE(v_checklist, '[]'::jsonb);
  ELSE
    v_checklist := '[]'::jsonb;
  END IF;

  IF jsonb_typeof(p_body -> 'details') = 'array' THEN
    FOR v_detail IN SELECT * FROM jsonb_array_elements(p_body -> 'details') LOOP
      SELECT x INTO v_comp FROM jsonb_array_elements(v_components) x
      WHERE x ->> 'id' = v_detail ->> 'skill_competency_id' LIMIT 1;
      IF v_comp IS NULL THEN
        RAISE EXCEPTION 'Komponen kompetensi tidak dikenal.' USING ERRCODE = 'TS400';
      END IF;
      v_score := (v_detail ->> 'score')::numeric;
      IF v_score IS NULL OR v_score < 0 OR v_score > (v_comp ->> 'max_score')::numeric THEN
        RAISE EXCEPTION 'Nilai komponen "%" harus antara 0 - %.', v_comp ->> 'competency_name', v_comp ->> 'max_score' USING ERRCODE = 'TS400';
      END IF;
      v_provisional := v_provisional + (v_score / (v_comp ->> 'max_score')::numeric) * (v_comp ->> 'weight')::numeric;
      v_row := jsonb_build_object(
        'skill_competency_id', v_comp ->> 'id',
        'competency_name', v_comp ->> 'competency_name',
        'weight', v_comp ->> 'weight',
        'max_score', v_comp ->> 'max_score',
        'score', v_score,
        'notes', CASE WHEN v_detail ->> 'notes' IS NULL THEN NULL ELSE left(v_detail ->> 'notes', 500) END);
      v_rows := v_rows || v_row;
    END LOOP;
  END IF;

  IF jsonb_array_length(v_rows) <> jsonb_array_length(v_components) THEN
    RAISE EXCEPTION 'Semua komponen kompetensi wajib diberi nilai.' USING ERRCODE = 'TS400';
  END IF;

  DELETE FROM assessment_details WHERE assessment_id = v_a.id;
  FOR v_row IN SELECT * FROM jsonb_array_elements(v_rows) LOOP
    INSERT INTO assessment_details (assessment_id, skill_competency_id, competency_name, weight, max_score, score, notes)
    VALUES (v_a.id,
            (v_row ->> 'skill_competency_id')::uuid,
            v_row ->> 'competency_name',
            (v_row ->> 'weight')::numeric,
            (v_row ->> 'max_score')::numeric,
            (v_row ->> 'score')::numeric,
            v_row ->> 'notes');
  END LOOP;

  UPDATE exam_assessments
  SET total_score = round(v_provisional, 2),
      recommendation = v_recommendation,
      examiner_notes = v_notes,
      checklist_state = v_checklist
  WHERE id = v_a.id;

  PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'ASSESSMENT_DRAFT_SAVED', 'exam_assessment', v_a.id::text,
    'Draf penilaian disimpan (skor sementara ' || round(v_provisional, 2) || ').',
    NULL, jsonb_build_object('total', round(v_provisional, 2), 'components', jsonb_array_length(v_rows)),
    p_ip, p_ua);
  RETURN jsonb_build_object('saved', true);
END;
$fn$;

-- Finalisasi: atomik, sinkron ke exam_results, terkunci setelah selesai.
CREATE OR REPLACE FUNCTION ts_assessment_finalize(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e examiners%ROWTYPE; v_a record; v_skill skills%ROWTYPE;
  v_standard numeric; v_details jsonb; v_component_count int;
  v_weight_total numeric := 0; v_total numeric := 0; v_d jsonb;
  v_recommendation text; v_final_status text;
  v_was_finalized boolean; v_was_authorized boolean;
  v_existing exam_results%ROWTYPE; v_result_id uuid; v_participant record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT * INTO v_e FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
  IF v_e.id IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;

  SELECT ea.*, es.participant_skill_id, ps.examiner_id, ps.participant_id, ps.skill_id, ps.status AS ps_status
  INTO v_a
  FROM exam_assessments ea
  JOIN exam_sessions es ON es.id = ea.exam_session_id
  JOIN participant_skills ps ON ps.id = es.participant_skill_id
  WHERE ea.id = p_id;
  IF v_a.id IS NULL OR v_a.examiner_id <> v_e.id THEN
    RAISE EXCEPTION 'Lembar penilaian tidak ditemukan atau bukan milik Anda.' USING ERRCODE = 'TS404';
  END IF;
  IF v_a.is_finalized AND NOT v_a.correction_authorized THEN
    RAISE EXCEPTION 'Nilai sudah difinalisasi dan terkunci. Koreksi memerlukan otorisasi Superadmin.' USING ERRCODE = 'TS423';
  END IF;

  SELECT * INTO v_skill FROM skills WHERE id = v_a.skill_id;
  v_standard := COALESCE(v_skill.passing_standard,
    COALESCE((SELECT (value)::numeric FROM system_settings WHERE key = 'default_passing_standard'), 75));

  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_details FROM (
    SELECT ad.*, sc.competency_id FROM assessment_details ad
    JOIN skill_competencies sc ON sc.id = ad.skill_competency_id
    WHERE ad.assessment_id = v_a.id) x;
  SELECT count(*)::int INTO v_component_count FROM skill_competencies WHERE skill_id = v_a.skill_id;

  IF jsonb_array_length(v_details) = 0 THEN
    RAISE EXCEPTION 'Belum ada nilai komponen. Simpan draf nilai terlebih dahulu.' USING ERRCODE = 'TS400';
  END IF;
  IF jsonb_array_length(v_details) <> v_component_count THEN
    RAISE EXCEPTION 'Belum semua komponen kompetensi memiliki nilai.' USING ERRCODE = 'TS400';
  END IF;

  FOR v_d IN SELECT * FROM jsonb_array_elements(v_details) LOOP
    v_weight_total := v_weight_total + (v_d ->> 'weight')::numeric;
  END LOOP;
  IF round(v_weight_total) <> 100 THEN
    RAISE EXCEPTION 'Total bobot komponen skill ini % (harus tepat 100). Atur komponen di Master Data Skill.', round(v_weight_total, 2) USING ERRCODE = 'TS400';
  END IF;
  FOR v_d IN SELECT * FROM jsonb_array_elements(v_details) LOOP
    IF (v_d ->> 'score')::numeric IS NULL OR (v_d ->> 'score')::numeric < 0
       OR (v_d ->> 'score')::numeric > (v_d ->> 'max_score')::numeric THEN
      RAISE EXCEPTION 'Nilai komponen "%" tidak valid.', v_d ->> 'competency_name' USING ERRCODE = 'TS400';
    END IF;
    v_total := v_total + ((v_d ->> 'score')::numeric / (v_d ->> 'max_score')::numeric) * (v_d ->> 'weight')::numeric;
  END LOOP;
  v_total := round(v_total, 2);

  IF v_a.recommendation IS NOT NULL AND v_a.recommendation IN ('kompeten','belum_kompeten','perlu_uji_ulang') THEN
    v_recommendation := v_a.recommendation;
  ELSE
    v_recommendation := 'belum_kompeten';
  END IF;
  v_final_status := CASE WHEN v_total >= v_standard THEN 'kompeten' ELSE v_recommendation END;

  v_was_finalized := v_a.is_finalized;
  v_was_authorized := v_a.correction_authorized;

  UPDATE exam_assessments
  SET is_finalized = true, finalized_at = now(), total_score = v_total, correction_authorized = false
  WHERE id = v_a.id;
  UPDATE exam_sessions SET finished_at = now(), status = 'selesai' WHERE id = v_a.exam_session_id;
  UPDATE exam_schedules SET status = 'selesai' WHERE participant_skill_id = v_a.participant_skill_id;
  UPDATE participant_skills
  SET status = CASE WHEN v_final_status = 'perlu_uji_ulang' THEN 'perlu_uji_ulang' ELSE 'selesai' END
  WHERE id = v_a.participant_skill_id;

  SELECT * INTO v_existing FROM exam_results WHERE participant_id = v_a.participant_id AND skill_id = v_a.skill_id;
  IF v_existing.id IS NOT NULL THEN
    UPDATE exam_results
    SET assessment_id = v_a.id, examiner_id = v_e.id, total_score = v_total, passing_standard = v_standard,
        final_status = v_final_status, examiner_notes = v_a.examiner_notes,
        is_locked = true, correction_authorized = false,
        correction_count = CASE WHEN v_was_finalized AND v_was_authorized THEN v_existing.correction_count + 1 ELSE v_existing.correction_count END,
        finalized_at = now()
    WHERE id = v_existing.id
    RETURNING id INTO v_result_id;
  ELSE
    INSERT INTO exam_results (participant_id, skill_id, assessment_id, examiner_id, total_score,
                              passing_standard, final_status, examiner_notes, is_locked, finalized_at)
    VALUES (v_a.participant_id, v_a.skill_id, v_a.id, v_e.id, v_total, v_standard,
            v_final_status, v_a.examiner_notes, true, now())
    RETURNING id INTO v_result_id;
  END IF;

  SELECT u.full_name INTO v_participant
  FROM participants p JOIN users u ON u.id = p.user_id WHERE p.id = v_a.participant_id;

  IF v_was_finalized AND v_was_authorized THEN
    PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'RESULT_CORRECTED', 'exam_result', v_result_id::text,
      'Koreksi nilai selesai untuk peserta "' || v_participant.full_name || '" pada skill "' || v_skill.name || '".',
      jsonb_build_object('total_lama', v_a.total_score, 'status_lama', CASE WHEN v_existing.id IS NULL THEN NULL ELSE v_existing.final_status END),
      jsonb_build_object('total_baru', v_total, 'status_baru', v_final_status, 'alasan', v_a.correction_reason),
      p_ip, p_ua);
  ELSIF v_was_finalized THEN
    PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'EXAM_RETEST_FINALIZED', 'exam_result', v_result_id::text,
      'Uji ulang difinalisasi untuk peserta "' || v_participant.full_name || '" pada skill "' || v_skill.name || '".',
      jsonb_build_object('total_lama', CASE WHEN v_existing.id IS NULL THEN NULL ELSE v_existing.total_score END),
      jsonb_build_object('total_baru', v_total, 'status_baru', v_final_status),
      p_ip, p_ua);
  ELSE
    PERFORM _ts_audit(v_ctx.user_id, 'penguji', 'ASSESSMENT_FINALIZED', 'exam_result', v_result_id::text,
      'Penilaian difinalisasi untuk peserta "' || v_participant.full_name || '" pada skill "' || v_skill.name || '" (skor ' || v_total || ', status ' || v_final_status || ').',
      NULL,
      jsonb_build_object('total', v_total, 'status', v_final_status, 'passing_standard', v_standard),
      p_ip, p_ua);
  END IF;

  RETURN jsonb_build_object('result_id', v_result_id, 'total_score', v_total,
    'passing_standard', v_standard, 'final_status', v_final_status);
END;
$fn$;
-- ============================================================================
-- HASIL UJIAN
-- ============================================================================

-- Daftar hasil (Superadmin: semua; Penguji: hanya peserta yang diujinya).
CREATE OR REPLACE FUNCTION ts_results_list(p_token uuid, p_q text, p_skill_id uuid, p_status text,
  p_unit text, p_date_from text, p_date_to text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_eid uuid; v_page int; v_per int; v_total int; v_rows jsonb; v_where text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  IF v_ctx.role = 'penguji' THEN
    SELECT id INTO v_eid FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
    IF v_eid IS NULL THEN
      RAISE EXCEPTION 'Profil penguji belum tersedia.' USING ERRCODE = 'TS404';
    END IF;
  END IF;
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));

  -- Filter dijalankan lewat placeholder ($n) + USING sehingga terlindungi dari injeksi SQL.
  v_where :=
    ' AND ($1::text IS NULL OR $1::text = '''' OR lower(pu.full_name) LIKE ''%'' || $1::text || ''%''' ||
    ' OR lower(COALESCE(pp.nik,'''')) LIKE ''%'' || $1::text || ''%''' ||
    ' OR lower(pu.username) LIKE ''%'' || $1::text || ''%'')' ||
    ' AND ($2::uuid IS NULL OR er.skill_id = $2::uuid)' ||
    ' AND ($3::text IS NULL OR $3::text = '''' OR er.final_status = $3::text)' ||
    ' AND ($4::text IS NULL OR $4::text = '''' OR lower(COALESCE(pp.work_unit,'''')) LIKE ''%'' || $4::text || ''%'')' ||
    ' AND ($5::text IS NULL OR $5::text = '''' OR er.finalized_at::date >= $5::text::date)' ||
    ' AND ($6::text IS NULL OR $6::text = '''' OR er.finalized_at::date <= $6::text::date)' ||
    CASE WHEN v_eid IS NOT NULL THEN ' AND er.examiner_id = $7::uuid'
         ELSE ' AND ($7::uuid IS NULL OR $7::uuid = $7::uuid)' END;

  EXECUTE 'SELECT count(*)::int FROM exam_results er JOIN skills s ON s.id = er.skill_id ' ||
          'JOIN participants p ON p.id = er.participant_id JOIN users pu ON pu.id = p.user_id ' ||
          'LEFT JOIN participant_profiles pp ON pp.participant_id = p.id WHERE true' || v_where
  INTO v_total USING p_q, p_skill_id, p_status, p_unit, p_date_from, p_date_to, v_eid;

  EXECUTE 'SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.finalized_at DESC NULLS LAST), ''[]''::jsonb) FROM (' ||
    'SELECT er.id, er.total_score, er.passing_standard, er.final_status, er.examiner_notes, ' ||
           'er.is_locked, er.correction_authorized, er.correction_count, ' ||
           'er.last_correction_at, er.last_correction_reason, er.finalized_at, er.created_at, ' ||
           's.id AS skill_id, s.name AS skill_name, s.category AS skill_category, s.code AS skill_code, ' ||
           'p.id AS participant_id, pu.full_name AS participant_name, pu.username AS participant_username, ' ||
           'pp.nik, pp.profession, pp.position, pp.work_unit, ' ||
           'eu.full_name AS examiner_name, er.assessment_id ' ||
    'FROM exam_results er JOIN skills s ON s.id = er.skill_id ' ||
    'JOIN participants p ON p.id = er.participant_id JOIN users pu ON pu.id = p.user_id ' ||
    'LEFT JOIN participant_profiles pp ON pp.participant_id = p.id ' ||
    'LEFT JOIN examiners e ON e.id = er.examiner_id LEFT JOIN users eu ON eu.id = e.user_id ' ||
    'WHERE true' || v_where ||
    ' ORDER BY er.finalized_at DESC NULLS LAST ' ||
    'LIMIT ' || v_per::text || ' OFFSET ' || ((v_page - 1) * v_per)::text || ') x'
  INTO v_rows USING p_q, p_skill_id, p_status, p_unit, p_date_from, p_date_to, v_eid;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

-- Detail hasil + komponen nilai + riwayat koreksi.
CREATE OR REPLACE FUNCTION ts_result_detail(p_token uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_eid uuid; v_row jsonb; v_components jsonb; v_corrections jsonb; v_mine boolean;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji', 'peserta']);

  SELECT to_jsonb(x) INTO v_row FROM (
    SELECT er.id, er.total_score, er.passing_standard, er.final_status, er.examiner_notes,
           er.is_locked, er.correction_authorized, er.correction_count,
           er.last_correction_at, er.last_correction_reason, er.finalized_at, er.created_at,
           s.id AS skill_id, s.name AS skill_name, s.category AS skill_category, s.code AS skill_code,
           p.id AS participant_id, pu.full_name AS participant_name, pu.username AS participant_username,
           pp.nik, pp.profession, pp.position, pp.work_unit,
           eu.full_name AS examiner_name, er.assessment_id
    FROM exam_results er
    JOIN skills s ON s.id = er.skill_id
    JOIN participants p ON p.id = er.participant_id
    JOIN users pu ON pu.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    LEFT JOIN examiners e ON e.id = er.examiner_id
    LEFT JOIN users eu ON eu.id = e.user_id
    WHERE er.id = p_id) x;
  IF v_row IS NULL THEN
    RAISE EXCEPTION 'Hasil ujian tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  IF v_ctx.role = 'peserta' THEN
    SELECT EXISTS (SELECT 1 FROM exam_results er JOIN participants p ON p.id = er.participant_id
                   WHERE er.id = p_id AND p.user_id = v_ctx.user_id) INTO v_mine;
    IF NOT v_mine THEN
      RAISE EXCEPTION 'Anda hanya dapat melihat hasil Anda sendiri.' USING ERRCODE = 'TS403';
    END IF;
  ELSIF v_ctx.role = 'penguji' THEN
    SELECT id INTO v_eid FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
    IF v_eid IS NULL THEN
      RAISE EXCEPTION 'Profil penguji belum tersedia.' USING ERRCODE = 'TS404';
    END IF;
    SELECT EXISTS (SELECT 1 FROM exam_results WHERE id = p_id AND examiner_id = v_eid) INTO v_mine;
    IF NOT v_mine THEN
      RAISE EXCEPTION 'Hasil ini bukan tanggung jawab Anda.' USING ERRCODE = 'TS403';
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.competency_name), '[]'::jsonb) INTO v_components FROM (
    SELECT competency_name, score, max_score, weight, notes
    FROM assessment_details WHERE assessment_id = (v_row ->> 'assessment_id')::uuid
    ORDER BY competency_name) x;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_corrections FROM (
    SELECT a.action, a.description, a.old_values, a.new_values, a.created_at, u.full_name AS actor
    FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
    WHERE a.entity_type = 'exam_result' AND a.entity_id = p_id::text
      AND a.action IN ('RESULT_CORRECTED', 'RESULT_CORRECTION_AUTHORIZED', 'EXAM_RETEST_FINALIZED', 'ASSESSMENT_FINALIZED')
    ORDER BY a.created_at DESC) x;

  RETURN jsonb_build_object('result', v_row, 'components', v_components, 'corrections', v_corrections);
END;
$fn$;

-- Ekspor hasil (audit + data; berkas dibangun di frontend).
CREATE OR REPLACE FUNCTION ts_results_export(p_token uuid, p_q text, p_skill_id uuid, p_status text,
  p_unit text, p_date_from text, p_date_to text, p_format text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_rows jsonb; v_where text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  v_where :=
    ' AND ($1::text IS NULL OR $1::text = '''' OR lower(pu.full_name) LIKE ''%'' || $1::text || ''%''' ||
    ' OR lower(COALESCE(pp.nik,'''')) LIKE ''%'' || $1::text || ''%''' ||
    ' OR lower(pu.username) LIKE ''%'' || $1::text || ''%'')' ||
    ' AND ($2::uuid IS NULL OR er.skill_id = $2::uuid)' ||
    ' AND ($3::text IS NULL OR $3::text = '''' OR er.final_status = $3::text)' ||
    ' AND ($4::text IS NULL OR $4::text = '''' OR lower(COALESCE(pp.work_unit,'''')) LIKE ''%'' || $4::text || ''%'')' ||
    ' AND ($5::text IS NULL OR $5::text = '''' OR er.finalized_at::date >= $5::text::date)' ||
    ' AND ($6::text IS NULL OR $6::text = '''' OR er.finalized_at::date <= $6::text::date)';

  EXECUTE 'SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> ''tanggal'' DESC), ''[]''::jsonb) FROM (' ||
    'SELECT er.id, pu.full_name AS participant_name, pu.username AS participant_username, pp.nik, ' ||
           'pp.profession, pp.position, pp.work_unit, s.name AS skill_name, eu.full_name AS examiner_name, ' ||
           'er.total_score, er.passing_standard, er.final_status, er.finalized_at ' ||
    'FROM exam_results er JOIN skills s ON s.id = er.skill_id ' ||
    'JOIN participants p ON p.id = er.participant_id JOIN users pu ON pu.id = p.user_id ' ||
    'LEFT JOIN participant_profiles pp ON pp.participant_id = p.id ' ||
    'LEFT JOIN examiners e ON e.id = er.examiner_id LEFT JOIN users eu ON eu.id = e.user_id ' ||
    'WHERE true' || v_where || ') q, ' ||
    'LATERAL (SELECT jsonb_build_object(' ||
      '''peserta'', q.participant_name, ''username'', q.participant_username, ''nik'', COALESCE(q.nik,''''), ' ||
      '''profesi'', COALESCE(q.profession,''''), ''jabatan'', COALESCE(q.position,''''), ''unit'', COALESCE(q.work_unit,''''), ' ||
      '''skill'', q.skill_name, ''penguji'', COALESCE(q.examiner_name,''''), ''skor'', q.total_score, ' ||
      '''standar'', q.passing_standard, ''status'', q.final_status, ' ||
      '''tanggal'', COALESCE(to_char(q.finalized_at, ''YYYY-MM-DD''), '''')) AS rowj) l'
  INTO v_rows USING p_q, p_skill_id, p_status, p_unit, p_date_from, p_date_to;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'REPORT_EXPORTED', 'export', 'results-' || COALESCE(p_format, 'csv'),
    'Superadmin mengekspor hasil ujian (' || upper(COALESCE(p_format, 'csv')) || ', ' || jsonb_array_length(v_rows) || ' baris).');
  RETURN jsonb_build_object('rows', v_rows);
END;
$fn$;

-- ============================================================================
-- MANAJEMEN AKUN (SUPERADMIN)
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_accounts_list(p_token uuid, p_role text, p_q text, p_status text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));

  SELECT count(*)::int INTO v_total
  FROM users u JOIN roles r ON r.id = u.role_id
  WHERE u.deleted_at IS NULL
    AND (p_role IS NULL OR p_role = '' OR p_role = 'x' OR (p_role IN ('peserta','penguji','superadmin') AND r.code = p_role))
    AND (p_q IS NULL OR p_q = '' OR lower(u.username) LIKE '%' || lower(p_q) || '%'
         OR lower(u.full_name) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(u.email,'')) LIKE '%' || lower(p_q) || '%')
    AND (p_status IS NULL OR p_status = '' OR p_status = 'x'
         OR (p_status = 'aktif' AND u.is_active) OR (p_status = 'nonaktif' AND NOT u.is_active));

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.role, x.full_name), '[]'::jsonb) INTO v_rows FROM (
    SELECT u.id, u.username, u.full_name, u.email, u.is_active, u.must_change_password,
           u.last_login_at, u.created_at, r.code AS role,
           CASE WHEN r.code = 'peserta' THEN (SELECT count(*)::int FROM participant_skills ps
             JOIN participants p2 ON p2.id = ps.participant_id WHERE p2.user_id = u.id) ELSE NULL END AS skill_count
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE u.deleted_at IS NULL
      AND (p_role IS NULL OR p_role = '' OR p_role = 'x' OR (p_role IN ('peserta','penguji','superadmin') AND r.code = p_role))
      AND (p_q IS NULL OR p_q = '' OR lower(u.username) LIKE '%' || lower(p_q) || '%'
           OR lower(u.full_name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(u.email,'')) LIKE '%' || lower(p_q) || '%')
      AND (p_status IS NULL OR p_status = '' OR p_status = 'x'
           OR (p_status = 'aktif' AND u.is_active) OR (p_status = 'nonaktif' AND NOT u.is_active))
    ORDER BY r.code, u.full_name
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_account_create(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_role_code text; v_uname text; v_name text; v_mail text; v_nip text;
  v_role roles%ROWTYPE; v_user users%ROWTYPE; v_temp text; v_hash text;
  v_participants participants%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  v_role_code := p_body ->> 'role_code';
  IF v_role_code NOT IN ('peserta','penguji','superadmin') THEN
    RAISE EXCEPTION 'Peran akun tidak valid. Pilih: peserta, penguji, atau superadmin.' USING ERRCODE = 'TS400';
  END IF;
  v_uname := lower(btrim(COALESCE(p_body ->> 'username', '')));
  IF v_uname !~ '^[a-z0-9._-]{4,40}$' THEN
    RAISE EXCEPTION 'Username 4-40 karakter, hanya huruf kecil, angka, titik, underscore, atau strip.' USING ERRCODE = 'TS400';
  END IF;
  v_name := btrim(COALESCE(p_body ->> 'full_name', ''));
  IF length(v_name) < 3 OR length(v_name) > 150 THEN
    RAISE EXCEPTION 'Nama lengkap wajib diisi (3-150 karakter).' USING ERRCODE = 'TS400';
  END IF;
  v_mail := CASE WHEN p_body ->> 'email' IS NULL OR btrim(p_body ->> 'email') = '' THEN NULL ELSE btrim(p_body ->> 'email') END;
  IF v_mail IS NOT NULL AND v_mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Format email tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  v_nip := CASE WHEN p_body ->> 'employee_no' IS NULL OR btrim(p_body ->> 'employee_no') = '' THEN NULL ELSE btrim(p_body ->> 'employee_no') END;
  IF v_nip IS NOT NULL AND v_nip !~ '^\d{8,18}$' THEN
    RAISE EXCEPTION 'NIP hanya boleh 8-18 digit angka.' USING ERRCODE = 'TS400';
  END IF;

  IF EXISTS (SELECT 1 FROM users WHERE lower(username) = v_uname AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Username "%" sudah digunakan.', v_uname USING ERRCODE = 'TS409';
  END IF;

  v_temp := _ts_gen_password();
  v_hash := crypt(v_temp, gen_salt('bf', 10));

  SELECT * INTO v_role FROM roles WHERE code = v_role_code;
  INSERT INTO users (role_id, username, password_hash, full_name, email, must_change_password)
  VALUES (v_role.id, v_uname, v_hash, v_name, v_mail, true)
  RETURNING * INTO v_user;

  IF v_role_code = 'peserta' THEN
    INSERT INTO participants (user_id, employee_no) VALUES (v_user.id, v_nip)
    RETURNING * INTO v_participants;
    INSERT INTO participant_profiles (participant_id, full_name, email) VALUES (v_participants.id, v_name, v_mail);
  ELSIF v_role_code = 'penguji' THEN
    INSERT INTO examiners (user_id, employee_no) VALUES (v_user.id, v_nip);
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'ACCOUNT_CREATED', 'user', v_user.id::text,
    'Akun ' || v_role_code || ' "' || v_uname || '" (' || v_name || ') dibuat oleh Superadmin.',
    NULL, jsonb_build_object('username', v_uname, 'role', v_role_code, 'email', v_mail), p_ip, p_ua);

  RETURN jsonb_build_object(
    'user', jsonb_build_object('id', v_user.id, 'username', v_user.username, 'full_name', v_user.full_name, 'email', v_user.email),
    'temp_password', v_temp,
    'note', 'Kata sandi sementara hanya ditampilkan sekali. Pengguna wajib menggantinya saat login pertama.');
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_account_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_user record; v_next jsonb; v_old jsonb; v_diff jsonb; v_others int;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  SELECT u.*, r.code AS role INTO v_user
  FROM users u JOIN roles r ON r.id = u.role_id
  WHERE u.id = p_id AND u.deleted_at IS NULL;
  IF v_user.id IS NULL THEN
    RAISE EXCEPTION 'Akun tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  v_old := jsonb_build_object('full_name', v_user.full_name, 'email', v_user.email, 'is_active', v_user.is_active);
  v_next := jsonb_build_object(
    'full_name', CASE WHEN p_body ? 'full_name' THEN btrim(p_body ->> 'full_name') ELSE v_old ->> 'full_name' END,
    'email',     CASE WHEN p_body ? 'email' THEN CASE WHEN btrim(COALESCE(p_body ->> 'email','')) = '' THEN NULL ELSE btrim(p_body ->> 'email') END
                 ELSE v_old ->> 'email' END,
    'is_active', CASE WHEN p_body ? 'is_active' THEN ((p_body ->> 'is_active')::boolean) ELSE (v_old ->> 'is_active')::boolean END);

  IF length(COALESCE(v_next ->> 'full_name', '')) < 3 OR length(COALESCE(v_next ->> 'full_name', '')) > 150 THEN
    RAISE EXCEPTION 'Nama lengkap wajib 3-150 karakter.' USING ERRCODE = 'TS400';
  END IF;
  IF v_next ->> 'email' IS NOT NULL AND v_next ->> 'email' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Format email tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  IF v_user.id = v_ctx.user_id AND (v_next ->> 'is_active')::boolean = false THEN
    RAISE EXCEPTION 'Anda tidak dapat menonaktifkan akun sendiri.' USING ERRCODE = 'TS400';
  END IF;
  IF v_user.role = 'superadmin' AND (v_next ->> 'is_active')::boolean = false THEN
    SELECT count(*)::int INTO v_others
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE r.code = 'superadmin' AND u.is_active AND u.deleted_at IS NULL AND u.id <> v_user.id;
    IF v_others = 0 THEN
      RAISE EXCEPTION 'Minimal harus ada satu Superadmin aktif.' USING ERRCODE = 'TS400';
    END IF;
  END IF;

  UPDATE users SET full_name = v_next ->> 'full_name', email = v_next ->> 'email',
    is_active = (v_next ->> 'is_active')::boolean
  WHERE id = v_user.id;

  IF v_user.role = 'peserta' THEN
    UPDATE participant_profiles SET full_name = v_next ->> 'full_name',
      email = COALESCE(v_next ->> 'email', email)
    WHERE participant_id = (SELECT id FROM participants WHERE user_id = v_user.id);
  END IF;

  v_diff := _ts_json_diff(v_old, v_next);
  IF v_diff <> '{}'::jsonb THEN
    PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'ACCOUNT_UPDATED', 'user', v_user.id::text,
      'Akun "' || v_user.username || '" diperbarui oleh Superadmin.', v_old, v_next, p_ip, p_ua);
  END IF;
  RETURN jsonb_build_object('updated', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_account_reset_password(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_user users%ROWTYPE; v_temp text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  SELECT * INTO v_user FROM users WHERE id = p_id AND deleted_at IS NULL;
  IF v_user.id IS NULL THEN
    RAISE EXCEPTION 'Akun tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  v_temp := _ts_gen_password();
  UPDATE users SET password_hash = crypt(v_temp, gen_salt('bf', 10)),
    must_change_password = true, token_version = token_version + 1
  WHERE id = v_user.id;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'PASSWORD_RESET', 'user', v_user.id::text,
    'Kata sandi akun "' || v_user.username || '" direset oleh Superadmin.');
  RETURN jsonb_build_object('temp_password', v_temp,
    'note', 'Kata sandi sementara hanya ditampilkan sekali. Pengguna wajib menggantinya saat login berikutnya.');
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_account_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_user users%ROWTYPE; v_others int; v_refs record; v_has_history boolean;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  IF p_id = v_ctx.user_id THEN
    RAISE EXCEPTION 'Anda tidak dapat menghapus akun sendiri.' USING ERRCODE = 'TS400';
  END IF;
  SELECT * INTO v_user FROM users WHERE id = p_id AND deleted_at IS NULL;
  IF v_user.id IS NULL THEN
    RAISE EXCEPTION 'Akun tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF EXISTS (SELECT 1 FROM roles r WHERE r.id = v_user.role_id AND r.code = 'superadmin') THEN
    SELECT count(*)::int INTO v_others
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE r.code = 'superadmin' AND u.is_active AND u.deleted_at IS NULL AND u.id <> v_user.id;
    IF v_others = 0 THEN
      RAISE EXCEPTION 'Minimal harus ada satu Superadmin aktif.' USING ERRCODE = 'TS400';
    END IF;
  END IF;

  SELECT
    (SELECT count(*)::int FROM participant_skills ps JOIN participants p ON p.id = ps.participant_id WHERE p.user_id = v_user.id) AS ps_count,
    (SELECT count(*)::int FROM exam_results er JOIN participants p ON p.id = er.participant_id WHERE p.user_id = v_user.id) AS er_count,
    (SELECT count(*)::int FROM exam_assessments ea JOIN examiners e ON e.id = ea.examiner_id WHERE e.user_id = v_user.id) AS ea_count,
    (SELECT count(*)::int FROM examiner_assignments xa JOIN examiners e ON e.id = xa.examiner_id WHERE e.user_id = v_user.id) AS xa_count
  INTO v_refs;
  v_has_history := (v_refs.ps_count + v_refs.er_count + v_refs.ea_count + v_refs.xa_count) > 0;

  IF v_has_history THEN
    UPDATE users SET is_active = false, deleted_at = now() WHERE id = v_user.id;
    PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'ACCOUNT_DELETED', 'user', v_user.id::text,
      'Akun "' || v_user.username || '" dinonaktifkan (soft delete) karena memiliki riwayat ujian.',
      NULL, jsonb_build_object('mode', 'soft'), p_ip, p_ua);
    RETURN jsonb_build_object('mode', 'soft',
      'note', 'Akun dinonaktifkan secara lunak karena memiliki riwayat ujian. Data historis tetap tersimpan.');
  END IF;

  DELETE FROM users WHERE id = v_user.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'ACCOUNT_DELETED', 'user', v_user.id::text,
    'Akun "' || v_user.username || '" dihapus permanen (tanpa riwayat ujian).',
    NULL, jsonb_build_object('mode', 'hard'), p_ip, p_ua);
  RETURN jsonb_build_object('mode', 'hard', 'note', 'Akun dihapus permanen.');
END;
$fn$;
-- ============================================================================
-- MASTER DATA SKILL
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_skills_list(p_token uuid, p_q text, p_category text, p_active text,
  p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(100, GREATEST(5, COALESCE(p_per_page, 10)));

  SELECT count(*)::int INTO v_total FROM skills s
  WHERE s.deleted_at IS NULL
    AND (p_q IS NULL OR p_q = '' OR lower(s.name) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(s.code,'')) LIKE '%' || lower(p_q) || '%')
    AND (p_category IS NULL OR p_category = '' OR lower(COALESCE(s.category,'')) LIKE '%' || lower(p_category) || '%')
    AND (p_active IS NULL OR p_active = '' OR p_active = 'x'
         OR (p_active = 'true' AND s.is_active) OR (p_active = 'false' AND NOT s.is_active));

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.name), '[]'::jsonb) INTO v_rows FROM (
    SELECT s.*, s.passing_standard,
           (SELECT count(*)::int FROM skill_competencies sc WHERE sc.skill_id = s.id) AS component_count,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.skill_id = s.id) AS assigned_count,
           COALESCE((SELECT SUM(sc.weight) FROM skill_competencies sc WHERE sc.skill_id = s.id), 0) AS weight_total
    FROM skills s
    WHERE s.deleted_at IS NULL
      AND (p_q IS NULL OR p_q = '' OR lower(s.name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(s.code,'')) LIKE '%' || lower(p_q) || '%')
      AND (p_category IS NULL OR p_category = '' OR lower(COALESCE(s.category,'')) LIKE '%' || lower(p_category) || '%')
      AND (p_active IS NULL OR p_active = '' OR p_active = 'x'
           OR (p_active = 'true' AND s.is_active) OR (p_active = 'false' AND NOT s.is_active))
    ORDER BY s.name
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_skill_detail(p_token uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_skill skills%ROWTYPE; v_components jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  SELECT * INTO v_skill FROM skills WHERE id = p_id AND deleted_at IS NULL;
  IF v_skill.id IS NULL THEN
    RAISE EXCEPTION 'Skill tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no NULLS LAST, x.competency_name), '[]'::jsonb) INTO v_components FROM (
    SELECT sc.id, sc.weight, sc.max_score, sc.order_no,
           c.id AS competency_id, c.code AS competency_code, c.name AS competency_name, c.description,
           (SELECT count(*)::int FROM competency_indicators i WHERE i.competency_id = c.id) AS indicator_count
    FROM skill_competencies sc
    JOIN competencies c ON c.id = sc.competency_id AND c.deleted_at IS NULL
    WHERE sc.skill_id = p_id
    ORDER BY sc.order_no NULLS LAST, c.name) x;
  RETURN jsonb_build_object('skill', to_jsonb(v_skill), 'components', v_components);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_skill_create(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_name text; v_code text; v_category text; v_desc text; v_passing numeric;
  v_skill skills%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_name := btrim(COALESCE(p_body ->> 'name', ''));
  IF length(v_name) < 3 OR length(v_name) > 150 THEN
    RAISE EXCEPTION 'Nama skill wajib diisi (3-150 karakter).' USING ERRCODE = 'TS400';
  END IF;
  v_code := CASE WHEN p_body ->> 'code' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'code'), 40) END;
  v_category := CASE WHEN p_body ->> 'category' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'category'), 80) END;
  v_desc := CASE WHEN p_body ->> 'description' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'description'), 2000) END;
  v_passing := CASE WHEN p_body ? 'passing_standard' AND COALESCE(p_body ->> 'passing_standard','') <> ''
                    THEN (p_body ->> 'passing_standard')::numeric ELSE 75 END;
  IF v_passing IS NULL OR v_passing < 0 OR v_passing > 100 THEN
    RAISE EXCEPTION 'Standar kelulusan harus antara 0-100.' USING ERRCODE = 'TS400';
  END IF;

  BEGIN
    INSERT INTO skills (code, name, category, description, passing_standard)
    VALUES (v_code, v_name, v_category, v_desc, v_passing)
    RETURNING * INTO v_skill;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Data sudah ada (melanggar keunikan data).' USING ERRCODE = 'TS409';
  END;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_CREATED', 'skill', v_skill.id::text,
    'Skill "' || v_name || '" dibuat.',
    NULL, jsonb_build_object('code', v_code, 'name', v_name, 'category', v_category, 'passing_standard', v_passing),
    p_ip, p_ua);
  RETURN jsonb_build_object('skill', to_jsonb(v_skill));
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_skill_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_skill skills%ROWTYPE; v_next jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_skill FROM skills WHERE id = p_id AND deleted_at IS NULL;
  IF v_skill.id IS NULL THEN
    RAISE EXCEPTION 'Skill tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  v_next := jsonb_build_object(
    'code', CASE WHEN p_body ? 'code' THEN CASE WHEN btrim(COALESCE(p_body ->> 'code','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'code'), 40) END ELSE v_skill.code END,
    'name', CASE WHEN p_body ? 'name' THEN btrim(p_body ->> 'name') ELSE v_skill.name END,
    'category', CASE WHEN p_body ? 'category' THEN CASE WHEN btrim(COALESCE(p_body ->> 'category','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'category'), 80) END ELSE v_skill.category END,
    'description', CASE WHEN p_body ? 'description' THEN CASE WHEN btrim(COALESCE(p_body ->> 'description','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'description'), 2000) END ELSE v_skill.description END,
    'passing_standard', CASE WHEN p_body ? 'passing_standard' AND COALESCE(p_body ->> 'passing_standard','') <> ''
                        THEN (p_body ->> 'passing_standard')::numeric ELSE v_skill.passing_standard END,
    'is_active', CASE WHEN p_body ? 'is_active' THEN (p_body ->> 'is_active')::boolean ELSE v_skill.is_active END);

  IF length(COALESCE(v_next ->> 'name','')) < 3 OR length(COALESCE(v_next ->> 'name','')) > 150 THEN
    RAISE EXCEPTION 'Nama skill wajib diisi (3-150 karakter).' USING ERRCODE = 'TS400';
  END IF;
  IF (v_next ->> 'passing_standard')::numeric < 0 OR (v_next ->> 'passing_standard')::numeric > 100 THEN
    RAISE EXCEPTION 'Standar kelulusan harus antara 0-100.' USING ERRCODE = 'TS400';
  END IF;

  BEGIN
    UPDATE skills SET code = v_next ->> 'code', name = v_next ->> 'name',
      category = v_next ->> 'category', description = v_next ->> 'description',
      passing_standard = (v_next ->> 'passing_standard')::numeric,
      is_active = (v_next ->> 'is_active')::boolean
    WHERE id = v_skill.id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Kode skill sudah digunakan skill lain.' USING ERRCODE = 'TS409';
  END;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_UPDATED', 'skill', v_skill.id::text,
    'Skill "' || (v_next ->> 'name') || '" diperbarui.',
    jsonb_build_object('code', v_skill.code, 'name', v_skill.name, 'category', v_skill.category,
      'passing_standard', v_skill.passing_standard, 'is_active', v_skill.is_active),
    v_next, p_ip, p_ua);
  RETURN jsonb_build_object('updated', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_skill_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_skill skills%ROWTYPE; v_refs record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_skill FROM skills WHERE id = p_id AND deleted_at IS NULL;
  IF v_skill.id IS NULL THEN
    RAISE EXCEPTION 'Skill tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT
    (SELECT count(*)::int FROM participant_skills ps WHERE ps.skill_id = v_skill.id) AS ps,
    (SELECT count(*)::int FROM exam_results er WHERE er.skill_id = v_skill.id) AS er,
    (SELECT count(*)::int FROM skill_competencies sc WHERE sc.skill_id = v_skill.id) AS sc
  INTO v_refs;

  IF (v_refs.ps + v_refs.er) > 0 THEN
    UPDATE skills SET is_active = false, deleted_at = now() WHERE id = v_skill.id;
    PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_DELETED', 'skill', v_skill.id::text,
      'Skill "' || v_skill.name || '" dihapus lunak (soft delete) karena memiliki riwayat penugasan/ujian.',
      NULL, jsonb_build_object('mode', 'soft'), p_ip, p_ua);
    RETURN jsonb_build_object('mode', 'soft', 'note', 'Skill dinonaktifkan secara lunak karena memiliki riwayat ujian.');
  END IF;

  DELETE FROM skills WHERE id = v_skill.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_DELETED', 'skill', v_skill.id::text,
    'Skill "' || v_skill.name || '" dihapus permanen.',
    NULL, jsonb_build_object('mode', 'hard'), p_ip, p_ua);
  RETURN jsonb_build_object('mode', 'hard', 'note', 'Skill dihapus permanen.');
END;
$fn$;

-- Komponen kompetensi per skill.
CREATE OR REPLACE FUNCTION ts_skill_component_add(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_skill skills%ROWTYPE; v_competency_id uuid;
  v_weight numeric; v_max_score numeric; v_order int; v_comp record;
  v_dup boolean; v_sc skill_competencies%ROWTYPE; v_sum numeric;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_skill FROM skills WHERE id = p_id AND deleted_at IS NULL;
  IF v_skill.id IS NULL THEN
    RAISE EXCEPTION 'Skill tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  v_competency_id := NULLIF(p_body ->> 'competency_id', '')::uuid;
  v_weight := NULLIF(p_body ->> 'weight','')::numeric;
  v_max_score := NULLIF(p_body ->> 'max_score','')::numeric;
  IF v_competency_id IS NULL THEN
    RAISE EXCEPTION 'Kompetensi wajib dipilih.' USING ERRCODE = 'TS400';
  END IF;
  IF v_weight IS NULL OR v_weight <= 0 OR v_weight > 100 THEN
    RAISE EXCEPTION 'Bobot harus antara 0-100.' USING ERRCODE = 'TS400';
  END IF;
  IF v_max_score IS NULL OR v_max_score <= 0 THEN
    RAISE EXCEPTION 'Nilai maksimal harus lebih dari 0.' USING ERRCODE = 'TS400';
  END IF;
  SELECT id, name INTO v_comp FROM competencies WHERE id = v_competency_id AND deleted_at IS NULL;
  IF v_comp.id IS NULL THEN
    RAISE EXCEPTION 'Kompetensi tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT EXISTS (SELECT 1 FROM skill_competencies WHERE skill_id = v_skill.id AND competency_id = v_competency_id)
  INTO v_dup;
  IF v_dup THEN
    RAISE EXCEPTION 'Kompetensi sudah menjadi komponen skill ini.' USING ERRCODE = 'TS409';
  END IF;
  v_order := CASE WHEN COALESCE(p_body ->> 'order_no','') <> '' THEN (p_body ->> 'order_no')::int END;

  INSERT INTO skill_competencies (skill_id, competency_id, weight, max_score, order_no)
  VALUES (v_skill.id, v_competency_id, v_weight, v_max_score,
          COALESCE(v_order, (SELECT COALESCE(MAX(order_no),0)+1 FROM skill_competencies WHERE skill_id = v_skill.id)))
  RETURNING * INTO v_sc;

  SELECT COALESCE(SUM(weight), 0) INTO v_sum FROM skill_competencies WHERE skill_id = v_skill.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_COMPETENCY_ADDED', 'skill', v_skill.id::text,
    'Komponen kompetensi "' || v_comp.name || '" (bobot ' || v_weight || ') ditambahkan ke skill "' || v_skill.name || '".',
    NULL, jsonb_build_object('competency_id', v_competency_id, 'weight', v_weight, 'max_score', v_max_score),
    p_ip, p_ua);
  RETURN jsonb_build_object('component', to_jsonb(v_sc), 'weight_total', v_sum,
    'warning', CASE WHEN v_sum > 100 THEN 'Total bobot melebihi 100.'
                    WHEN v_sum = 100 THEN NULL
                    ELSE 'Total bobot belum 100.' END);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_skill_component_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_sc record; v_weight numeric; v_max_score numeric; v_order int; v_sum numeric;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT sc.*, s.name AS skill_name INTO v_sc
  FROM skill_competencies sc JOIN skills s ON s.id = sc.skill_id
  WHERE sc.id = p_id;
  IF v_sc.id IS NULL THEN
    RAISE EXCEPTION 'Komponen tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  v_weight := CASE WHEN COALESCE(p_body ->> 'weight','') <> '' THEN (p_body ->> 'weight')::numeric ELSE (v_sc.weight)::numeric END;
  v_max_score := CASE WHEN COALESCE(p_body ->> 'max_score','') <> '' THEN (p_body ->> 'max_score')::numeric ELSE (v_sc.max_score)::numeric END;
  v_order := CASE WHEN COALESCE(p_body ->> 'order_no','') <> '' THEN (p_body ->> 'order_no')::int ELSE v_sc.order_no END;
  IF v_weight IS NULL OR v_weight <= 0 OR v_weight > 100 THEN
    RAISE EXCEPTION 'Bobot harus antara 0-100.' USING ERRCODE = 'TS400';
  END IF;
  IF v_max_score IS NULL OR v_max_score <= 0 THEN
    RAISE EXCEPTION 'Nilai maksimal harus lebih dari 0.' USING ERRCODE = 'TS400';
  END IF;
  UPDATE skill_competencies SET weight = v_weight, max_score = v_max_score, order_no = v_order
  WHERE id = v_sc.id;
  SELECT COALESCE(SUM(weight), 0) INTO v_sum FROM skill_competencies WHERE skill_id = v_sc.skill_id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_COMPETENCY_UPDATED', 'skill_competency', v_sc.id::text,
    'Komponen skill "' || v_sc.skill_name || '" diperbarui.',
    jsonb_build_object('weight', v_sc.weight, 'max_score', v_sc.max_score, 'order_no', v_sc.order_no),
    jsonb_build_object('weight', v_weight, 'max_score', v_max_score, 'order_no', v_order),
    p_ip, p_ua);
  RETURN jsonb_build_object('updated', true, 'weight_total', v_sum,
    'warning', CASE WHEN v_sum > 100 THEN 'Total bobot melebihi 100.'
                    WHEN v_sum = 100 THEN NULL
                    ELSE 'Total bobot belum 100.' END);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_skill_component_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_sc record; v_used int; v_sum numeric;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT sc.*, s.name AS skill_name INTO v_sc
  FROM skill_competencies sc JOIN skills s ON s.id = sc.skill_id
  WHERE sc.id = p_id;
  IF v_sc.id IS NULL THEN
    RAISE EXCEPTION 'Komponen tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT count(*)::int INTO v_used FROM assessment_details WHERE skill_competency_id = v_sc.id;
  IF v_used > 0 THEN
    RAISE EXCEPTION 'Komponen tidak dapat dihapus karena sudah dipakai dalam penilaian ujian.' USING ERRCODE = 'TS409';
  END IF;
  DELETE FROM skill_competencies WHERE id = v_sc.id;
  SELECT COALESCE(SUM(weight), 0) INTO v_sum FROM skill_competencies WHERE skill_id = v_sc.skill_id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILL_COMPETENCY_DELETED', 'skill_competency', v_sc.id::text,
    'Komponen kompetensi dihapus dari skill "' || v_sc.skill_name || '".',
    jsonb_build_object('weight', v_sc.weight, 'max_score', v_sc.max_score), NULL, p_ip, p_ua);
  RETURN jsonb_build_object('deleted', true, 'weight_total', v_sum);
END;
$fn$;

-- ============================================================================
-- MASTER DATA KOMPETENSI
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_competencies_list(p_token uuid, p_q text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(100, GREATEST(5, COALESCE(p_per_page, 20)));

  SELECT count(*)::int INTO v_total FROM competencies c
  WHERE c.deleted_at IS NULL
    AND (p_q IS NULL OR p_q = '' OR lower(c.name) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(c.code,'')) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(c.description,'')) LIKE '%' || lower(p_q) || '%');

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.name), '[]'::jsonb) INTO v_rows FROM (
    SELECT c.*,
           (SELECT count(*)::int FROM competency_indicators i WHERE i.competency_id = c.id) AS indicator_count,
           (SELECT count(*)::int FROM skill_competencies sc WHERE sc.competency_id = c.id) AS skill_count
    FROM competencies c
    WHERE c.deleted_at IS NULL
      AND (p_q IS NULL OR p_q = '' OR lower(c.name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(c.code,'')) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(c.description,'')) LIKE '%' || lower(p_q) || '%')
    ORDER BY c.name
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_competency_detail(p_token uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_comp competencies%ROWTYPE; v_indicators jsonb; v_skills jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  SELECT * INTO v_comp FROM competencies WHERE id = p_id AND deleted_at IS NULL;
  IF v_comp.id IS NULL THEN
    RAISE EXCEPTION 'Kompetensi tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no, x.created_at), '[]'::jsonb) INTO v_indicators FROM (
    SELECT * FROM competency_indicators WHERE competency_id = p_id ORDER BY order_no, created_at) x;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.skill_name), '[]'::jsonb) INTO v_skills FROM (
    SELECT s.id, s.name AS skill_name, s.category, sc.weight, sc.max_score
    FROM skill_competencies sc JOIN skills s ON s.id = sc.skill_id AND s.deleted_at IS NULL
    WHERE sc.competency_id = p_id ORDER BY s.name) x;
  RETURN jsonb_build_object('competency', to_jsonb(v_comp), 'indicators', v_indicators, 'skills', v_skills);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_competency_create(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_name text; v_code text; v_desc text; v_comp competencies%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_name := btrim(COALESCE(p_body ->> 'name', ''));
  IF length(v_name) < 3 OR length(v_name) > 150 THEN
    RAISE EXCEPTION 'Nama kompetensi wajib diisi (3-150 karakter).' USING ERRCODE = 'TS400';
  END IF;
  v_code := CASE WHEN p_body ->> 'code' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'code'), 40) END;
  v_desc := CASE WHEN p_body ->> 'description' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'description'), 2000) END;
  BEGIN
    INSERT INTO competencies (code, name, description) VALUES (v_code, v_name, v_desc)
    RETURNING * INTO v_comp;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Data sudah ada (melanggar keunikan data).' USING ERRCODE = 'TS409';
  END;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'COMPETENCY_CREATED', 'competency', v_comp.id::text,
    'Kompetensi "' || v_name || '" dibuat.',
    NULL, jsonb_build_object('code', v_code, 'name', v_name), p_ip, p_ua);
  RETURN jsonb_build_object('competency', to_jsonb(v_comp));
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_competency_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_comp competencies%ROWTYPE; v_next jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_comp FROM competencies WHERE id = p_id AND deleted_at IS NULL;
  IF v_comp.id IS NULL THEN
    RAISE EXCEPTION 'Kompetensi tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  v_next := jsonb_build_object(
    'code', CASE WHEN p_body ? 'code' THEN CASE WHEN btrim(COALESCE(p_body ->> 'code','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'code'), 40) END ELSE v_comp.code END,
    'name', CASE WHEN p_body ? 'name' THEN btrim(p_body ->> 'name') ELSE v_comp.name END,
    'description', CASE WHEN p_body ? 'description' THEN CASE WHEN btrim(COALESCE(p_body ->> 'description','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'description'), 2000) END ELSE v_comp.description END,
    'is_active', CASE WHEN p_body ? 'is_active' THEN (p_body ->> 'is_active')::boolean ELSE v_comp.is_active END);
  IF length(COALESCE(v_next ->> 'name','')) < 3 OR length(COALESCE(v_next ->> 'name','')) > 150 THEN
    RAISE EXCEPTION 'Nama kompetensi wajib diisi (3-150 karakter).' USING ERRCODE = 'TS400';
  END IF;
  BEGIN
    UPDATE competencies SET code = v_next ->> 'code', name = v_next ->> 'name',
      description = v_next ->> 'description', is_active = (v_next ->> 'is_active')::boolean
    WHERE id = v_comp.id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Kode kompetensi sudah digunakan kompetensi lain.' USING ERRCODE = 'TS409';
  END;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'COMPETENCY_UPDATED', 'competency', v_comp.id::text,
    'Kompetensi "' || (v_next ->> 'name') || '" diperbarui.',
    jsonb_build_object('code', v_comp.code, 'name', v_comp.name, 'description', v_comp.description, 'is_active', v_comp.is_active),
    v_next, p_ip, p_ua);
  RETURN jsonb_build_object('updated', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_competency_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_comp competencies%ROWTYPE; v_used int;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_comp FROM competencies WHERE id = p_id AND deleted_at IS NULL;
  IF v_comp.id IS NULL THEN
    RAISE EXCEPTION 'Kompetensi tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT (SELECT count(*)::int FROM skill_competencies sc WHERE sc.competency_id = v_comp.id) +
         (SELECT count(*)::int FROM assessment_details ad JOIN skill_competencies sc2 ON sc2.id = ad.skill_competency_id WHERE sc2.competency_id = v_comp.id)
  INTO v_used;
  IF v_used > 0 THEN
    UPDATE competencies SET is_active = false, deleted_at = now() WHERE id = v_comp.id;
    PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'COMPETENCY_DELETED', 'competency', v_comp.id::text,
      'Kompetensi "' || v_comp.name || '" dihapus lunak karena telah dipakai pada skill/penilaian.',
      NULL, jsonb_build_object('mode', 'soft'), p_ip, p_ua);
    RETURN jsonb_build_object('mode', 'soft', 'note', 'Kompetensi dinonaktifkan secara lunak karena sudah dipakai.');
  END IF;
  DELETE FROM competencies WHERE id = v_comp.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'COMPETENCY_DELETED', 'competency', v_comp.id::text,
    'Kompetensi "' || v_comp.name || '" dihapus permanen.',
    NULL, jsonb_build_object('mode', 'hard'), p_ip, p_ua);
  RETURN jsonb_build_object('mode', 'hard', 'note', 'Kompetensi dihapus permanen.');
END;
$fn$;

-- Indikator kompetensi.
CREATE OR REPLACE FUNCTION ts_indicator_add(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_comp record; v_name text; v_expected text; v_order int;
        v_ind competency_indicators%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT id, name INTO v_comp FROM competencies WHERE id = p_id AND deleted_at IS NULL;
  IF v_comp.id IS NULL THEN
    RAISE EXCEPTION 'Kompetensi tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  v_name := btrim(COALESCE(p_body ->> 'name', ''));
  IF length(v_name) < 3 THEN
    RAISE EXCEPTION 'Nama indikator wajib diisi (minimal 3 karakter).' USING ERRCODE = 'TS400';
  END IF;
  v_expected := CASE WHEN p_body ->> 'expected' IS NULL THEN NULL ELSE left(btrim(p_body ->> 'expected'), 1000) END;
  v_order := CASE WHEN COALESCE(p_body ->> 'order_no','') <> '' THEN (p_body ->> 'order_no')::int END;
  INSERT INTO competency_indicators (competency_id, name, expected, order_no)
  VALUES (v_comp.id, left(v_name, 500), v_expected,
          COALESCE(v_order, (SELECT COALESCE(MAX(order_no),0)+1 FROM competency_indicators WHERE competency_id = v_comp.id)))
  RETURNING * INTO v_ind;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'INDICATOR_CREATED', 'competency', v_comp.id::text,
    'Indikator ditambahkan ke kompetensi "' || v_comp.name || '".',
    NULL, jsonb_build_object('name', v_name), p_ip, p_ua);
  RETURN jsonb_build_object('indicator', to_jsonb(v_ind));
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_indicator_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_ind competency_indicators%ROWTYPE; v_name text; v_expected text; v_order int;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_ind FROM competency_indicators WHERE id = p_id;
  IF v_ind.id IS NULL THEN
    RAISE EXCEPTION 'Indikator tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  v_name := CASE WHEN p_body ? 'name' THEN btrim(p_body ->> 'name') ELSE v_ind.name END;
  IF length(v_name) < 3 THEN
    RAISE EXCEPTION 'Nama indikator wajib diisi (minimal 3 karakter).' USING ERRCODE = 'TS400';
  END IF;
  v_expected := CASE WHEN p_body ? 'expected' THEN CASE WHEN btrim(COALESCE(p_body ->> 'expected','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'expected'), 1000) END ELSE v_ind.expected END;
  v_order := CASE WHEN COALESCE(p_body ->> 'order_no','') <> '' THEN (p_body ->> 'order_no')::int ELSE v_ind.order_no END;
  UPDATE competency_indicators SET name = left(v_name, 500), expected = v_expected, order_no = v_order
  WHERE id = v_ind.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'INDICATOR_UPDATED', 'competency', v_ind.competency_id::text,
    'Indikator kompetensi diperbarui.',
    jsonb_build_object('name', v_ind.name, 'expected', v_ind.expected, 'order_no', v_ind.order_no),
    jsonb_build_object('name', v_name, 'expected', v_expected, 'order_no', v_order),
    p_ip, p_ua);
  RETURN jsonb_build_object('updated', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_indicator_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_ind competency_indicators%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_ind FROM competency_indicators WHERE id = p_id;
  IF v_ind.id IS NULL THEN
    RAISE EXCEPTION 'Indikator tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  DELETE FROM competency_indicators WHERE id = v_ind.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'INDICATOR_DELETED', 'competency', v_ind.competency_id::text,
    'Indikator kompetensi dihapus.',
    jsonb_build_object('name', v_ind.name), NULL, p_ip, p_ua);
  RETURN jsonb_build_object('deleted', true);
END;
$fn$;
-- ============================================================================
-- UJIAN (SUPERADMIN): penugasan, jadwal, otorisasi koreksi
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_exams_options(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_examiners jsonb; v_participants jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.full_name), '[]'::jsonb) INTO v_examiners FROM (
    SELECT e.id, u.full_name, e.specialization
    FROM examiners e JOIN users u ON u.id = e.user_id
    WHERE u.deleted_at IS NULL AND u.is_active
    ORDER BY u.full_name) x;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.full_name), '[]'::jsonb) INTO v_participants FROM (
    SELECT p.id, u.full_name, pp.nik, pp.work_unit
    FROM participants p JOIN users u ON u.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    WHERE u.deleted_at IS NULL AND u.is_active
    ORDER BY u.full_name) x;
  RETURN jsonb_build_object('examiners', v_examiners, 'participants', v_participants);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_exams_assignments(p_token uuid, p_q text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));

  SELECT count(*)::int INTO v_total
  FROM examiner_assignments ea
  JOIN examiners e ON e.id = ea.examiner_id JOIN users eu ON eu.id = e.user_id
  JOIN participants p ON p.id = ea.participant_id JOIN users pu ON pu.id = p.user_id
  WHERE eu.deleted_at IS NULL
    AND (p_q IS NULL OR p_q = '' OR lower(eu.full_name) LIKE '%' || lower(p_q) || '%'
         OR lower(pu.full_name) LIKE '%' || lower(p_q) || '%');

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_rows FROM (
    SELECT ea.id, ea.notes, ea.created_at,
           e.id AS examiner_id, eu.full_name AS examiner_name,
           p.id AS participant_id, pu.full_name AS participant_name, pu.username AS participant_username,
           (SELECT count(*)::int FROM participant_skills ps WHERE ps.participant_id = p.id AND ps.examiner_id = e.id) AS skill_count
    FROM examiner_assignments ea
    JOIN examiners e ON e.id = ea.examiner_id JOIN users eu ON eu.id = e.user_id
    JOIN participants p ON p.id = ea.participant_id JOIN users pu ON pu.id = p.user_id
    WHERE eu.deleted_at IS NULL
      AND (p_q IS NULL OR p_q = '' OR lower(eu.full_name) LIKE '%' || lower(p_q) || '%'
           OR lower(pu.full_name) LIKE '%' || lower(p_q) || '%')
    ORDER BY ea.created_at DESC
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_exam_assignment_create(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_examiner_id uuid; v_participant_id uuid; v_examiner record;
        v_participant record; v_dup boolean; v_notes text; v_row examiner_assignments%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_examiner_id := NULLIF(p_body ->> 'examiner_id','')::uuid;
  v_participant_id := NULLIF(p_body ->> 'participant_id','')::uuid;
  IF v_examiner_id IS NULL OR v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Penguji dan peserta wajib dipilih.' USING ERRCODE = 'TS400';
  END IF;
  SELECT e.id, u.full_name INTO v_examiner
  FROM examiners e JOIN users u ON u.id = e.user_id
  WHERE e.id = v_examiner_id AND u.deleted_at IS NULL;
  IF v_examiner.id IS NULL THEN
    RAISE EXCEPTION 'Penguji tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT p.id, u.full_name INTO v_participant
  FROM participants p JOIN users u ON u.id = p.user_id
  WHERE p.id = v_participant_id AND u.deleted_at IS NULL;
  IF v_participant.id IS NULL THEN
    RAISE EXCEPTION 'Peserta tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT EXISTS (SELECT 1 FROM examiner_assignments WHERE examiner_id = v_examiner_id AND participant_id = v_participant_id)
  INTO v_dup;
  IF v_dup THEN
    RAISE EXCEPTION 'Peserta sudah ditugaskan kepada penguji ini.' USING ERRCODE = 'TS409';
  END IF;
  v_notes := CASE WHEN p_body ->> 'notes' IS NULL THEN NULL ELSE left(p_body ->> 'notes', 500) END;
  INSERT INTO examiner_assignments (examiner_id, participant_id, notes, assigned_by)
  VALUES (v_examiner_id, v_participant_id, v_notes, v_ctx.user_id)
  RETURNING * INTO v_row;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'ASSIGNMENT_CREATED', 'examiner_assignment', v_row.id::text,
    'Peserta "' || v_participant.full_name || '" ditugaskan kepada penguji "' || v_examiner.full_name || '".',
    NULL, jsonb_build_object('examiner_id', v_examiner_id, 'participant_id', v_participant_id), p_ip, p_ua);
  RETURN jsonb_build_object('assignment', to_jsonb(v_row));
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_exam_assignment_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_row record; v_used int;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT ea.*, eu.full_name AS examiner_name, pu.full_name AS participant_name
  INTO v_row
  FROM examiner_assignments ea
  JOIN examiners e ON e.id = ea.examiner_id JOIN users eu ON eu.id = e.user_id
  JOIN participants p ON p.id = ea.participant_id JOIN users pu ON pu.id = p.user_id
  WHERE ea.id = p_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT count(*)::int INTO v_used
  FROM participant_skills
  WHERE participant_id = v_row.participant_id AND examiner_id = v_row.examiner_id AND status <> 'belum_diuji';
  IF v_used > 0 THEN
    RAISE EXCEPTION 'Penugasan tidak dapat dihapus karena sudah ada aktivitas ujian.' USING ERRCODE = 'TS409';
  END IF;
  DELETE FROM examiner_assignments WHERE id = v_row.id;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'ASSIGNMENT_DELETED', 'examiner_assignment', v_row.id::text,
    'Penugasan peserta "' || v_row.participant_name || '" dari penguji "' || v_row.examiner_name || '" dihapus.',
    NULL, NULL, p_ip, p_ua);
  RETURN jsonb_build_object('deleted', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_exams_schedules(p_token uuid, p_q text, p_status text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 15)));

  SELECT count(*)::int INTO v_total
  FROM exam_schedules es
  JOIN participant_skills ps ON ps.id = es.participant_skill_id
  JOIN participants p ON p.id = ps.participant_id JOIN users pu ON pu.id = p.user_id
  JOIN skills s ON s.id = ps.skill_id
  LEFT JOIN examiners e ON e.id = es.examiner_id LEFT JOIN users eu ON eu.id = e.user_id
  WHERE (p_status IS NULL OR p_status = '' OR p_status = 'x'
         OR (p_status IN ('terjadwal','berlangsung','selesai','dibatalkan') AND es.status = p_status))
    AND (p_q IS NULL OR p_q = '' OR lower(pu.full_name) LIKE '%' || lower(p_q) || '%'
         OR lower(s.name) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(eu.full_name,'')) LIKE '%' || lower(p_q) || '%');

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.scheduled_date DESC), '[]'::jsonb) INTO v_rows FROM (
    SELECT es.id, es.scheduled_date, es.scheduled_time, es.location, es.notes, es.status AS schedule_status,
           ps.id AS participant_skill_id, ps.status AS skill_status,
           s.name AS skill_name, s.category,
           pu.full_name AS participant_name, pp.nik, pp.work_unit,
           eu.full_name AS examiner_name,
           (SELECT es2.status FROM exam_sessions es2 WHERE es2.participant_skill_id = ps.id ORDER BY es2.started_at DESC LIMIT 1) AS session_status,
           (SELECT count(*)::int FROM exam_sessions es3 WHERE es3.participant_skill_id = ps.id) AS session_count
    FROM exam_schedules es
    JOIN participant_skills ps ON ps.id = es.participant_skill_id
    JOIN participants p ON p.id = ps.participant_id JOIN users pu ON pu.id = p.user_id
    LEFT JOIN participant_profiles pp ON pp.participant_id = p.id
    JOIN skills s ON s.id = ps.skill_id
    LEFT JOIN examiners e ON e.id = ps.examiner_id LEFT JOIN users eu ON eu.id = e.user_id
    WHERE (p_status IS NULL OR p_status = '' OR p_status = 'x'
           OR (p_status IN ('terjadwal','berlangsung','selesai','dibatalkan') AND es.status = p_status))
      AND (p_q IS NULL OR p_q = '' OR lower(pu.full_name) LIKE '%' || lower(p_q) || '%'
           OR lower(s.name) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(eu.full_name,'')) LIKE '%' || lower(p_q) || '%')
    ORDER BY es.scheduled_date DESC
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_exam_schedule_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_sched record; v_next jsonb := '{}'::jsonb; v_date text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT es.*, s.name AS skill_name, pu.full_name AS participant_name
  INTO v_sched
  FROM exam_schedules es
  JOIN participant_skills ps ON ps.id = es.participant_skill_id
  JOIN skills s ON s.id = ps.skill_id
  JOIN participants p ON p.id = ps.participant_id JOIN users pu ON pu.id = p.user_id
  WHERE es.id = p_id;
  IF v_sched.id IS NULL THEN
    RAISE EXCEPTION 'Jadwal tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  IF p_body ? 'scheduled_date' THEN
    v_date := btrim(COALESCE(p_body ->> 'scheduled_date',''));
    IF v_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RAISE EXCEPTION 'Tanggal tidak valid (YYYY-MM-DD).' USING ERRCODE = 'TS400';
    END IF;
    BEGIN
      v_date := v_date::date::text;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Tanggal tidak valid (YYYY-MM-DD).' USING ERRCODE = 'TS400';
    END;
    v_next := v_next || jsonb_build_object('scheduled_date', v_date);
  END IF;
  IF p_body ? 'scheduled_time' THEN
    v_next := v_next || jsonb_build_object('scheduled_time',
      CASE WHEN btrim(COALESCE(p_body ->> 'scheduled_time','')) = '' THEN NULL ELSE btrim(p_body ->> 'scheduled_time') END);
  END IF;
  IF p_body ? 'location' THEN
    v_next := v_next || jsonb_build_object('location',
      CASE WHEN btrim(COALESCE(p_body ->> 'location','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'location'), 150) END);
  END IF;
  IF p_body ? 'notes' THEN
    v_next := v_next || jsonb_build_object('notes',
      CASE WHEN btrim(COALESCE(p_body ->> 'notes','')) = '' THEN NULL ELSE left(btrim(p_body ->> 'notes'), 500) END);
  END IF;
  IF p_body ? 'status' THEN
    IF p_body ->> 'status' NOT IN ('terjadwal','berlangsung','selesai','dibatalkan') THEN
      RAISE EXCEPTION 'Status jadwal tidak valid.' USING ERRCODE = 'TS400';
    END IF;
    v_next := v_next || jsonb_build_object('status', p_body ->> 'status');
  END IF;

  UPDATE exam_schedules SET
    scheduled_date = CASE WHEN v_next ? 'scheduled_date' THEN (v_next ->> 'scheduled_date')::date ELSE scheduled_date END,
    scheduled_time = CASE WHEN v_next ? 'scheduled_time' THEN (v_next ->> 'scheduled_time')::time ELSE scheduled_time END,
    location = CASE WHEN v_next ? 'location' THEN v_next ->> 'location' ELSE location END,
    notes = CASE WHEN v_next ? 'notes' THEN v_next ->> 'notes' ELSE notes END,
    status = CASE WHEN v_next ? 'status' THEN v_next ->> 'status' ELSE status END
  WHERE id = v_sched.id;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SCHEDULE_UPDATED', 'exam_schedule', v_sched.id::text,
    'Jadwal ujian skill "' || v_sched.skill_name || '" (' || v_sched.participant_name || ') diperbarui oleh Superadmin.',
    jsonb_build_object('scheduled_date', v_sched.scheduled_date, 'location', v_sched.location, 'status', v_sched.status),
    v_next, p_ip, p_ua);
  RETURN jsonb_build_object('updated', true);
END;
$fn$;

-- Otorisasi koreksi nilai setelah finalisasi (wajib beralasan).
CREATE OR REPLACE FUNCTION ts_exam_correction_authorize(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_reason text; v_result record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_reason := btrim(COALESCE(p_body ->> 'reason',''));
  IF length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi (minimal 10 karakter).' USING ERRCODE = 'TS400';
  END IF;
  SELECT er.*, u.full_name AS participant_name, s.name AS skill_name
  INTO v_result
  FROM exam_results er
  JOIN participants p ON p.id = er.participant_id JOIN users u ON u.id = p.user_id
  JOIN skills s ON s.id = er.skill_id
  WHERE er.id = p_id;
  IF v_result.id IS NULL THEN
    RAISE EXCEPTION 'Hasil ujian tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF NOT v_result.is_locked THEN
    RAISE EXCEPTION 'Hasil ini sudah terbuka untuk koreksi.' USING ERRCODE = 'TS409';
  END IF;

  UPDATE exam_results SET is_locked = false, correction_authorized = true, last_correction_reason = v_reason
  WHERE id = p_id;
  IF v_result.assessment_id IS NOT NULL THEN
    UPDATE exam_assessments SET correction_authorized = true, correction_reason = v_reason
    WHERE id = v_result.assessment_id;
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'RESULT_CORRECTION_AUTHORIZED', 'exam_result', p_id::text,
    'Superadmin mengotorisasi koreksi nilai untuk peserta "' || v_result.participant_name || '" pada skill "' || v_result.skill_name || '". Alasan: ' || v_reason,
    NULL, jsonb_build_object('reason', v_reason, 'total_score', v_result.total_score, 'final_status', v_result.final_status),
    p_ip, p_ua);
  RETURN jsonb_build_object('authorized', true,
    'note', 'Penguji kini dapat mengubah dan memfinalisasi ulang nilai. Semua perubahan tercatat di audit log.');
END;
$fn$;

-- ============================================================================
-- AUDIT LOG (SUPERADMIN)
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_audit_list(p_token uuid, p_action text, p_role text, p_user_id text,
  p_entity_type text, p_date_from text, p_date_to text, p_q text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb; v_uid uuid;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_page := GREATEST(1, COALESCE(p_page, 1)); v_per := LEAST(100, GREATEST(5, COALESCE(p_per_page, 20)));
  IF p_user_id IS NOT NULL AND p_user_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    v_uid := p_user_id::uuid;
  END IF;

  SELECT count(*)::int INTO v_total
  FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
  WHERE (p_action IS NULL OR p_action = '' OR a.action = p_action)
    AND (p_role IS NULL OR p_role = '' OR p_role = 'x' OR (p_role IN ('peserta','penguji','superadmin') AND a.role = p_role))
    AND (v_uid IS NULL OR a.user_id = v_uid)
    AND (p_entity_type IS NULL OR p_entity_type = '' OR a.entity_type = p_entity_type)
    AND (p_date_from IS NULL OR p_date_from = '' OR a.created_at::date >= p_date_from::date)
    AND (p_date_to IS NULL OR p_date_to = '' OR a.created_at::date <= p_date_to::date)
    AND (p_q IS NULL OR p_q = '' OR lower(COALESCE(a.description,'')) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(u.username,'')) LIKE '%' || lower(p_q) || '%'
         OR lower(COALESCE(u.full_name,'')) LIKE '%' || lower(p_q) || '%');

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_rows FROM (
    SELECT a.id, a.action, a.entity_type, a.entity_id, a.description, a.old_values, a.new_values,
           a.ip_address, a.user_agent, a.created_at, a.role,
           u.username, u.full_name AS actor_name
    FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
    WHERE (p_action IS NULL OR p_action = '' OR a.action = p_action)
      AND (p_role IS NULL OR p_role = '' OR p_role = 'x' OR (p_role IN ('peserta','penguji','superadmin') AND a.role = p_role))
      AND (v_uid IS NULL OR a.user_id = v_uid)
      AND (p_entity_type IS NULL OR p_entity_type = '' OR a.entity_type = p_entity_type)
      AND (p_date_from IS NULL OR p_date_from = '' OR a.created_at::date >= p_date_from::date)
      AND (p_date_to IS NULL OR p_date_to = '' OR a.created_at::date <= p_date_to::date)
      AND (p_q IS NULL OR p_q = '' OR lower(COALESCE(a.description,'')) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(u.username,'')) LIKE '%' || lower(p_q) || '%'
           OR lower(COALESCE(u.full_name,'')) LIKE '%' || lower(p_q) || '%')
    ORDER BY a.created_at DESC
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_audit_actions(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.action), '[]'::jsonb) INTO v_rows FROM (
    SELECT action, count(*)::int AS c FROM audit_logs GROUP BY action ORDER BY action) x;
  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- ============================================================================
-- LAPORAN (SUPERADMIN) - 8 jenis
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_reports_meta(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  RETURN jsonb_build_object('reports', jsonb_build_array(
    jsonb_build_object('type','k1','title','Rekapitulasi Peserta per Unit Kerja','date_filter',false),
    jsonb_build_object('type','k2','title','Rekapitulasi Hasil Ujian per Profesi','date_filter',false),
    jsonb_build_object('type','k3','title','Rekapitulasi Kompetensi per Skill','date_filter',false),
    jsonb_build_object('type','k4','title','Rekapitulasi Aktivitas per Penguji','date_filter',false),
    jsonb_build_object('type','k5','title','Daftar Peserta Belum Kompeten','date_filter',true),
    jsonb_build_object('type','k6','title','Daftar Peserta Perlu Uji Ulang','date_filter',true),
    jsonb_build_object('type','k7','title','Jadwal & Pelaksanaan Ujian','date_filter',true),
    jsonb_build_object('type','k8','title','Statistik Kelulusan per Bulan','date_filter',false)));
END;
$fn$;

-- Inti perhitungan laporan (dipakai view & export).
CREATE OR REPLACE FUNCTION _ts_run_report(p_type text, p_df text, p_dt text, OUT title text, OUT columns jsonb, OUT rows jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_range text := ''; v_rows jsonb;
BEGIN
  title := CASE p_type
    WHEN 'k1' THEN 'Rekapitulasi Peserta per Unit Kerja'
    WHEN 'k2' THEN 'Rekapitulasi Hasil Ujian per Profesi'
    WHEN 'k3' THEN 'Rekapitulasi Kompetensi per Skill'
    WHEN 'k4' THEN 'Rekapitulasi Aktivitas per Penguji'
    WHEN 'k5' THEN 'Daftar Peserta Belum Kompeten'
    WHEN 'k6' THEN 'Daftar Peserta Perlu Uji Ulang'
    WHEN 'k7' THEN 'Jadwal & Pelaksanaan Ujian'
    WHEN 'k8' THEN 'Statistik Kelulusan per Bulan'
    ELSE NULL END;
  IF title IS NULL THEN
    RAISE EXCEPTION 'Jenis laporan tidak dikenal.' USING ERRCODE = 'TS400';
  END IF;

  IF p_df IS NOT NULL AND p_df <> '' THEN
    v_range := v_range || ' AND er.finalized_at::date >= ' || quote_literal(p_df) || '::date';
  END IF;
  IF p_dt IS NOT NULL AND p_dt <> '' THEN
    v_range := v_range || ' AND er.finalized_at::date <= ' || quote_literal(p_dt) || '::date';
  END IF;

  CASE p_type
    WHEN 'k1' THEN
      EXECUTE 'SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> ''jumlah_peserta'' DESC), ''[]''::jsonb) FROM (' ||
        'SELECT COALESCE(NULLIF(pp.work_unit,''''),''(Belum diisi)'') AS unit_kerja, ' ||
        'COUNT(DISTINCT p.id)::int AS jumlah_peserta, COUNT(DISTINCT er.id)::int AS sudah_diuji, ' ||
        'COUNT(DISTINCT CASE WHEN er.final_status = ''kompeten'' THEN er.id END)::int AS kompeten, ' ||
        'COUNT(DISTINCT CASE WHEN er.final_status = ''belum_kompeten'' THEN er.id END)::int AS belum_kompeten, ' ||
        'COUNT(DISTINCT CASE WHEN er.final_status = ''perlu_uji_ulang'' THEN er.id END)::int AS perlu_uji_ulang, ' ||
        'COALESCE(ROUND(AVG(er.total_score), 2), 0) AS rata_rata_skor ' ||
        'FROM participants p JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL ' ||
        'LEFT JOIN participant_profiles pp ON pp.participant_id = p.id ' ||
        'LEFT JOIN exam_results er ON er.participant_id = p.id ' ||
        'GROUP BY 1) q, ' ||
        'LATERAL (SELECT to_jsonb(q) || jsonb_build_object(''persentase_kelulusan'', ' ||
        '_ts_pct(q.kompeten, q.sudah_diuji)) AS rowj) l' INTO v_rows;
      columns := jsonb_build_array(
        jsonb_build_object('key','unit_kerja','label','Unit Kerja'),
        jsonb_build_object('key','jumlah_peserta','label','Jumlah Peserta'),
        jsonb_build_object('key','sudah_diuji','label','Sudah Diuji'),
        jsonb_build_object('key','kompeten','label','Kompeten'),
        jsonb_build_object('key','belum_kompeten','label','Belum Kompeten'),
        jsonb_build_object('key','perlu_uji_ulang','label','Perlu Uji Ulang'),
        jsonb_build_object('key','rata_rata_skor','label','Rata-rata Skor'),
        jsonb_build_object('key','persentase_kelulusan','label','% Kelulusan'));
    WHEN 'k2' THEN
      EXECUTE 'SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> ''jumlah_peserta'' DESC), ''[]''::jsonb) FROM (' ||
        'SELECT COALESCE(NULLIF(pp.profession,''''),''(Belum diisi)'') AS profesi, ' ||
        'COUNT(DISTINCT p.id)::int AS jumlah_peserta, COUNT(DISTINCT er.id)::int AS sudah_diuji, ' ||
        'COUNT(DISTINCT CASE WHEN er.final_status = ''kompeten'' THEN er.id END)::int AS kompeten, ' ||
        'COUNT(DISTINCT CASE WHEN er.final_status = ''belum_kompeten'' THEN er.id END)::int AS belum_kompeten, ' ||
        'COUNT(DISTINCT CASE WHEN er.final_status = ''perlu_uji_ulang'' THEN er.id END)::int AS perlu_uji_ulang, ' ||
        'COALESCE(ROUND(AVG(er.total_score), 2), 0) AS rata_rata_skor ' ||
        'FROM participants p JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL ' ||
        'LEFT JOIN participant_profiles pp ON pp.participant_id = p.id ' ||
        'LEFT JOIN exam_results er ON er.participant_id = p.id ' ||
        'GROUP BY 1) q, ' ||
        'LATERAL (SELECT to_jsonb(q) || jsonb_build_object(''persentase_kelulusan'', ' ||
        '_ts_pct(q.kompeten, q.sudah_diuji)) AS rowj) l' INTO v_rows;
      columns := jsonb_build_array(
        jsonb_build_object('key','profesi','label','Profesi'),
        jsonb_build_object('key','jumlah_peserta','label','Jumlah Peserta'),
        jsonb_build_object('key','sudah_diuji','label','Sudah Diuji'),
        jsonb_build_object('key','kompeten','label','Kompeten'),
        jsonb_build_object('key','belum_kompeten','label','Belum Kompeten'),
        jsonb_build_object('key','perlu_uji_ulang','label','Perlu Uji Ulang'),
        jsonb_build_object('key','rata_rata_skor','label','Rata-rata Skor'),
        jsonb_build_object('key','persentase_kelulusan','label','% Kelulusan'));
    WHEN 'k3' THEN
      EXECUTE 'SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> ''jumlah_peserta'' DESC, rowj ->> ''skill''), ''[]''::jsonb) FROM (' ||
        'SELECT s.name AS skill, COALESCE(s.category,''-'') AS kategori, s.passing_standard AS standar_kelulusan, ' ||
        'COUNT(er.id)::int AS jumlah_peserta, ' ||
        'COUNT(*) FILTER (WHERE er.final_status = ''kompeten'')::int AS kompeten, ' ||
        'COUNT(*) FILTER (WHERE er.final_status = ''belum_kompeten'')::int AS belum_kompeten, ' ||
        'COUNT(*) FILTER (WHERE er.final_status = ''perlu_uji_ulang'')::int AS perlu_uji_ulang, ' ||
        'COALESCE(ROUND(AVG(er.total_score), 2), 0) AS rata_rata_skor ' ||
        'FROM skills s LEFT JOIN exam_results er ON er.skill_id = s.id ' ||
        'WHERE s.deleted_at IS NULL ' ||
        'GROUP BY s.id, s.name, s.category, s.passing_standard) q, ' ||
        'LATERAL (SELECT to_jsonb(q) || jsonb_build_object(''persentase_kelulusan'', ' ||
        '_ts_pct(q.kompeten, q.jumlah_peserta)) AS rowj) l' INTO v_rows;
      columns := jsonb_build_array(
        jsonb_build_object('key','skill','label','Skill'),
        jsonb_build_object('key','kategori','label','Kategori'),
        jsonb_build_object('key','jumlah_peserta','label','Jumlah Peserta'),
        jsonb_build_object('key','kompeten','label','Kompeten'),
        jsonb_build_object('key','belum_kompeten','label','Belum Kompeten'),
        jsonb_build_object('key','perlu_uji_ulang','label','Perlu Uji Ulang'),
        jsonb_build_object('key','rata_rata_skor','label','Rata-rata Skor'),
        jsonb_build_object('key','standar_kelulusan','label','Standar Kelulusan'),
        jsonb_build_object('key','persentase_kelulusan','label','% Kelulusan'));
    WHEN 'k4' THEN
      EXECUTE 'SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.ujian_selesai DESC, x.penguji), ''[]''::jsonb) FROM (' ||
        'SELECT u.full_name AS penguji, COALESCE(e.specialization,''-'') AS spesialisasi, ' ||
        '(SELECT count(*)::int FROM examiner_assignments ea WHERE ea.examiner_id = e.id) AS peserta_ditugaskan, ' ||
        '(SELECT count(DISTINCT ps.participant_id)::int FROM participant_skills ps WHERE ps.examiner_id = e.id) AS peserta_diuji, ' ||
        '(SELECT count(*)::int FROM exam_results er WHERE er.examiner_id = e.id) AS ujian_selesai, ' ||
        'COALESCE((SELECT ROUND(AVG(er2.total_score), 2) FROM exam_results er2 WHERE er2.examiner_id = e.id), 0) AS rata_rata_skor ' ||
        'FROM examiners e JOIN users u ON u.id = e.user_id AND u.deleted_at IS NULL ' ||
        'ORDER BY 5 DESC, 1) x' INTO v_rows;
      columns := jsonb_build_array(
        jsonb_build_object('key','penguji','label','Penguji'),
        jsonb_build_object('key','spesialisasi','label','Spesialisasi'),
        jsonb_build_object('key','peserta_ditugaskan','label','Peserta Ditugaskan'),
        jsonb_build_object('key','peserta_diuji','label','Peserta Diuji'),
        jsonb_build_object('key','ujian_selesai','label','Ujian Selesai'),
        jsonb_build_object('key','rata_rata_skor','label','Rata-rata Skor'));
    WHEN 'k5', 'k6' THEN
      DECLARE v_status text := CASE WHEN p_type = 'k5' THEN 'belum_kompeten' ELSE 'perlu_uji_ulang' END;
      BEGIN
        EXECUTE 'SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.finalized_at DESC), ''[]''::jsonb) FROM (' ||
          'SELECT u.full_name AS peserta, pp.nik, COALESCE(pp.work_unit,''-'') AS unit_kerja, ' ||
          'COALESCE(pp.profession,''-'') AS profesi, s.name AS skill, er.total_score, er.passing_standard, ' ||
          'er.final_status, eu.full_name AS penguji, er.finalized_at ' ||
          'FROM exam_results er ' ||
          'JOIN participants p ON p.id = er.participant_id ' ||
          'JOIN users u ON u.id = p.user_id ' ||
          'LEFT JOIN participant_profiles pp ON pp.participant_id = p.id ' ||
          'JOIN skills s ON s.id = er.skill_id ' ||
          'LEFT JOIN examiners e ON e.id = er.examiner_id ' ||
          'LEFT JOIN users eu ON eu.id = e.user_id ' ||
          'WHERE er.final_status = ' || quote_literal(v_status) || v_range || ' ' ||
          'ORDER BY er.finalized_at DESC) x' INTO v_rows;
      END;
      columns := jsonb_build_array(
        jsonb_build_object('key','peserta','label','Nama Peserta'),
        jsonb_build_object('key','nik','label','NIK'),
        jsonb_build_object('key','unit_kerja','label','Unit Kerja'),
        jsonb_build_object('key','profesi','label','Profesi'),
        jsonb_build_object('key','skill','label','Skill'),
        jsonb_build_object('key','total_score','label','Total Skor'),
        jsonb_build_object('key','passing_standard','label','Standar Kelulusan'),
        jsonb_build_object('key','final_status','label','Status'),
        jsonb_build_object('key','penguji','label','Penguji'),
        jsonb_build_object('key','finalized_at','label','Tanggal Finalisasi'));
    WHEN 'k7' THEN
      DECLARE v_r2 text := '';
      BEGIN
        IF p_df IS NOT NULL AND p_df <> '' THEN
          v_r2 := v_r2 || ' AND es.scheduled_date >= ' || quote_literal(p_df) || '::date';
        END IF;
        IF p_dt IS NOT NULL AND p_dt <> '' THEN
          v_r2 := v_r2 || ' AND es.scheduled_date <= ' || quote_literal(p_dt) || '::date';
        END IF;
        EXECUTE 'SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.scheduled_date DESC), ''[]''::jsonb) FROM (' ||
          'SELECT es.scheduled_date, COALESCE(es.scheduled_time::text,''-'') AS scheduled_time, ' ||
          'COALESCE(es.location,''-'') AS location, ' ||
          'pu.full_name AS peserta, s.name AS skill, ' ||
          'COALESCE(eu.full_name,''(belum ditetapkan)'') AS penguji, ' ||
          'es.status AS status_jadwal, ps.status AS status_ujian ' ||
          'FROM exam_schedules es ' ||
          'JOIN participant_skills ps ON ps.id = es.participant_skill_id ' ||
          'JOIN participants p ON p.id = ps.participant_id ' ||
          'JOIN users pu ON pu.id = p.user_id ' ||
          'JOIN skills s ON s.id = ps.skill_id ' ||
          'LEFT JOIN examiners e ON e.id = es.examiner_id ' ||
          'LEFT JOIN users eu ON eu.id = e.user_id ' ||
          'WHERE true' || v_r2 || ' ' ||
          'ORDER BY es.scheduled_date DESC) x' INTO v_rows;
      END;
      columns := jsonb_build_array(
        jsonb_build_object('key','scheduled_date','label','Tanggal'),
        jsonb_build_object('key','scheduled_time','label','Jam'),
        jsonb_build_object('key','location','label','Lokasi'),
        jsonb_build_object('key','peserta','label','Peserta'),
        jsonb_build_object('key','skill','label','Skill'),
        jsonb_build_object('key','penguji','label','Penguji'),
        jsonb_build_object('key','status_jadwal','label','Status Jadwal'),
        jsonb_build_object('key','status_ujian','label','Status Ujian'));
    WHEN 'k8' THEN
      EXECUTE 'SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> ''bulan'' DESC), ''[]''::jsonb) FROM (' ||
        'SELECT to_char(date_trunc(''month'', er.finalized_at), ''YYYY-MM'') AS bulan, ' ||
        'COUNT(*)::int AS ujian_selesai, ' ||
        'COUNT(*) FILTER (WHERE er.final_status = ''kompeten'')::int AS kompeten, ' ||
        'COUNT(*) FILTER (WHERE er.final_status = ''belum_kompeten'')::int AS belum_kompeten, ' ||
        'COUNT(*) FILTER (WHERE er.final_status = ''perlu_uji_ulang'')::int AS perlu_uji_ulang ' ||
        'FROM exam_results er WHERE er.finalized_at IS NOT NULL ' ||
        'GROUP BY 1) q, ' ||
        'LATERAL (SELECT to_jsonb(q) || jsonb_build_object(''persentase_kelulusan'', ' ||
        '_ts_pct(q.kompeten, q.ujian_selesai)) AS rowj) l' INTO v_rows;
      columns := jsonb_build_array(
        jsonb_build_object('key','bulan','label','Bulan'),
        jsonb_build_object('key','ujian_selesai','label','Ujian Selesai'),
        jsonb_build_object('key','kompeten','label','Kompeten'),
        jsonb_build_object('key','belum_kompeten','label','Belum Kompeten'),
        jsonb_build_object('key','perlu_uji_ulang','label','Perlu Uji Ulang'),
        jsonb_build_object('key','persentase_kelulusan','label','% Kelulusan'));
    ELSE
      RAISE EXCEPTION 'Jenis laporan tidak dikenal.' USING ERRCODE = 'TS400';
  END CASE;
  rows := v_rows;
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_report_view(p_token uuid, p_type text, p_date_from text, p_date_to text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_rep record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_rep FROM _ts_run_report(p_type, p_date_from, p_date_to);
  RETURN jsonb_build_object('type', p_type, 'title', v_rep.title, 'columns', v_rep.columns, 'rows', v_rep.rows);
END;
$fn$;

-- Ekspor laporan (audit + data; berkas dibangun di frontend).
CREATE OR REPLACE FUNCTION ts_report_export(p_token uuid, p_type text, p_format text, p_date_from text, p_date_to text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_rep record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_rep FROM _ts_run_report(p_type, p_date_from, p_date_to);
  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'REPORT_EXPORTED', 'report', p_type,
    'Superadmin mengekspor laporan "' || v_rep.title || '" format ' || upper(COALESCE(p_format, 'csv')) ||
    ' (' || jsonb_array_length(v_rep.rows) || ' baris).');
  RETURN jsonb_build_object('type', p_type, 'title', v_rep.title, 'columns', v_rep.columns, 'rows', v_rep.rows);
END;
$fn$;

-- ============================================================================
-- PENGATURAN SISTEM (SUPERADMIN)
-- ============================================================================

CREATE OR REPLACE FUNCTION ts_settings_get(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_settings jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_settings FROM system_settings;
  RETURN jsonb_build_object('settings', v_settings, 'editable', jsonb_build_object(
    'default_passing_standard', jsonb_build_object('type','number','min',0,'max',100),
    'avatar_max_mb', jsonb_build_object('type','number','min',1,'max',10),
    'login_max_attempts', jsonb_build_object('type','number','min',3,'max',20),
    'lockout_minutes', jsonb_build_object('type','number','min',5,'max',120)));
END;
$fn$;

CREATE OR REPLACE FUNCTION ts_settings_update(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_old jsonb; v_k text; v_num numeric; v_changes jsonb := '{}'::jsonb; v_settings jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_old FROM system_settings;

  FOR v_k IN SELECT jsonb_object_keys(p_body) LOOP
    IF v_k NOT IN ('default_passing_standard','avatar_max_mb','login_max_attempts','lockout_minutes') THEN
      RAISE EXCEPTION 'Kunci pengaturan "%" tidak dikenal.', v_k USING ERRCODE = 'TS400';
    END IF;
    v_num := (p_body ->> v_k)::numeric;
    CASE v_k
      WHEN 'default_passing_standard' THEN
        IF v_num IS NULL OR v_num < 0 OR v_num > 100 THEN
          RAISE EXCEPTION 'Nilai "%" harus berupa angka antara 0 - 100.', v_k USING ERRCODE = 'TS400';
        END IF;
      WHEN 'avatar_max_mb' THEN
        IF v_num IS NULL OR v_num < 1 OR v_num > 10 THEN
          RAISE EXCEPTION 'Nilai "%" harus berupa angka antara 1 - 10.', v_k USING ERRCODE = 'TS400';
        END IF;
      WHEN 'login_max_attempts' THEN
        IF v_num IS NULL OR v_num < 3 OR v_num > 20 THEN
          RAISE EXCEPTION 'Nilai "%" harus berupa angka antara 3 - 20.', v_k USING ERRCODE = 'TS400';
        END IF;
      WHEN 'lockout_minutes' THEN
        IF v_num IS NULL OR v_num < 5 OR v_num > 120 THEN
          RAISE EXCEPTION 'Nilai "%" harus berupa angka antara 5 - 120.', v_k USING ERRCODE = 'TS400';
        END IF;
    END CASE;
    INSERT INTO system_settings (key, value, updated_by) VALUES (v_k, to_jsonb(round(v_num)::int), v_ctx.user_id)
    ON CONFLICT (key) DO UPDATE SET value = to_jsonb(round(v_num)::int), updated_by = v_ctx.user_id, updated_at = now();
    v_changes := v_changes || jsonb_build_object(v_k, jsonb_build_object('lama', v_old -> v_k, 'baru', round(v_num)::int));
  END LOOP;

  IF v_changes <> '{}'::jsonb THEN
    PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SETTINGS_UPDATED', 'settings', 'system',
      'Pengaturan sistem diperbarui (' || array_to_string(ARRAY(SELECT jsonb_object_keys(v_changes)), ', ') || ').',
      v_changes, NULL, p_ip, p_ua);
  END IF;

  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_settings FROM system_settings;
  RETURN jsonb_build_object('updated', true, 'settings', v_settings);
END;
$fn$;

-- ============================================================================
-- AVATAR (file_blobs di Neon)
-- ============================================================================

-- Unggah avatar (base64) untuk diri sendiri (peserta) atau peserta tujuan (superadmin).
CREATE OR REPLACE FUNCTION ts_avatar_upload(p_token uuid, p_participant_id uuid, p_filename text,
  p_mime text, p_data_base64 text, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_pid uuid; v_mime text; v_bytes bytea; v_max_mb int;
  v_old record; v_blob_id uuid; v_path text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['peserta', 'superadmin']);
  IF p_data_base64 IS NULL OR p_data_base64 = '' THEN
    RAISE EXCEPTION 'Berkas avatar wajib dipilih (kolom "avatar").' USING ERRCODE = 'TS400';
  END IF;
  v_mime := lower(COALESCE(p_mime, ''));
  IF v_mime NOT IN ('image/jpeg', 'image/jpg', 'image/png') THEN
    RAISE EXCEPTION 'Format avatar harus JPG, JPEG, atau PNG.' USING ERRCODE = 'TS400';
  END IF;

  v_max_mb := COALESCE((SELECT (value)::int FROM system_settings WHERE key = 'avatar_max_mb'), 2);
  IF v_max_mb IS NULL OR v_max_mb < 1 THEN v_max_mb := 2; END IF;

  BEGIN
    v_bytes := decode(p_data_base64, 'base64');
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Data unggahan tidak valid.' USING ERRCODE = 'TS400';
  END;
  IF octet_length(v_bytes) > v_max_mb * 1024 * 1024 THEN
    RAISE EXCEPTION 'Ukuran avatar maksimal % MB.', v_max_mb USING ERRCODE = 'TS413';
  END IF;

  IF v_ctx.role = 'superadmin' THEN
    v_pid := p_participant_id;
    IF v_pid IS NULL THEN
      RAISE EXCEPTION 'Superadmin harus menyertakan participant_id peserta tujuan.' USING ERRCODE = 'TS400';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM participants WHERE id = v_pid) THEN
      RAISE EXCEPTION 'Peserta tidak ditemukan.' USING ERRCODE = 'TS404';
    END IF;
  ELSE
    SELECT id INTO v_pid FROM participants WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
    IF v_pid IS NULL THEN
      RAISE EXCEPTION 'Profil peserta belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
    END IF;
  END IF;

  SELECT avatar_path INTO v_old FROM participant_profiles WHERE participant_id = v_pid;
  v_mime := CASE WHEN v_mime = 'image/png' THEN 'image/png' ELSE 'image/jpeg' END;
  INSERT INTO file_blobs (mime_type, content) VALUES (v_mime, v_bytes)
  RETURNING id INTO v_blob_id;
  v_path := 'db:' || v_blob_id::text;
  UPDATE participant_profiles SET avatar_path = v_path WHERE participant_id = v_pid;
  IF v_old.avatar_path IS NOT NULL AND v_old.avatar_path LIKE 'db:%' AND v_old.avatar_path <> v_path THEN
    DELETE FROM file_blobs WHERE id = (substring(v_old.avatar_path from 4))::uuid;
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'AVATAR_UPDATED', 'participant_profile', v_pid::text,
    'Avatar peserta diperbarui (' || COALESCE(p_filename, 'avatar') || ', ' ||
    round(octet_length(v_bytes) / 1024.0) || ' KB).', NULL, NULL, p_ip, p_ua);
  RETURN jsonb_build_object('avatar_path', v_path, 'avatar_url', '/api/blob/' || v_blob_id::text);
END;
$fn$;

-- Baca avatar dengan pemeriksaan hak akses; mengembalikan base64.
CREATE OR REPLACE FUNCTION ts_avatar_read(p_token uuid, p_ref text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_id uuid; v_prof record; v_allowed boolean; v_row record; v_eid uuid;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  IF p_ref LIKE 'db:%' THEN p_ref := substring(p_ref from 4); END IF;
  IF p_ref IS NULL OR p_ref !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RAISE EXCEPTION 'ID berkas tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  v_id := p_ref::uuid;

  SELECT pp.participant_id, p.user_id INTO v_prof
  FROM participant_profiles pp
  JOIN participants p ON p.id = pp.participant_id
  WHERE pp.avatar_path = 'db:' || p_ref;
  IF v_ctx.role = 'superadmin' THEN
    v_allowed := true;
  ELSIF v_prof IS NULL THEN
    RAISE EXCEPTION 'Avatar tidak ditemukan.' USING ERRCODE = 'TS404';
  ELSIF v_ctx.role = 'peserta' THEN
    IF v_prof.user_id <> v_ctx.user_id THEN
      RAISE EXCEPTION 'Anda hanya dapat melihat avatar Anda sendiri.' USING ERRCODE = 'TS403';
    END IF;
    v_allowed := true;
  ELSE
    SELECT id INTO v_eid FROM examiners WHERE user_id = v_ctx.user_id AND deleted_at IS NULL;
    SELECT EXISTS (
      SELECT 1 FROM examiner_assignments WHERE examiner_id = v_eid AND participant_id = v_prof.participant_id
      UNION ALL
      SELECT 1 FROM participant_skills WHERE examiner_id = v_eid AND participant_id = v_prof.participant_id
      LIMIT 1) INTO v_allowed;
    IF NOT COALESCE(v_allowed, false) THEN
      RAISE EXCEPTION 'Anda tidak berhak melihat avatar peserta ini.' USING ERRCODE = 'TS403';
    END IF;
  END IF;

  SELECT mime_type, encode(content, 'base64') AS b64 INTO v_row FROM file_blobs WHERE id = v_id;
  IF v_row.mime_type IS NULL THEN
    RAISE EXCEPTION 'Avatar tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  RETURN jsonb_build_object('mime_type', v_row.mime_type, 'data', v_row.b64);
END;
$fn$;

-- ============================================================================
-- PENGUNCIAN HAK AKSES PERAN ts_app
-- ============================================================================
SELECT ts_grant_app_role();
