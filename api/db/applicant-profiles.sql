-- ============================================================================
-- TEST-SKILL - Migrasi Fitur "Profil Pelamar"
-- Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan
-- Dinas Kesehatan Kabupaten Kutai Kartanegara
-- ----------------------------------------------------------------------------
-- Menambahkan tabel applicant_profiles + seluruh fungsi backend ts_applicant_*
-- untuk menu Profil Pelamar (akses: Superadmin penuh, Penguji read-only).
--
-- IDEMPOTEN: aman dijalankan berulang (IF NOT EXISTS / CREATE OR REPLACE).
-- Dijalankan otomatis oleh `npm run migrate` SETELAH db/schema.sql dan
-- db/backend.sql (lihat api/db/migrate.js), atau manual:
--   psql "$DATABASE_URL_OWNER" -f db/applicant-profiles.sql
--
-- Desain keamanan (sama dengan backend.sql):
--   * Seluruh fungsi SECURITY DEFINER dengan search_path terkunci;
--   * Sesi (token) dan peran divalidasi DI DALAM fungsi (_ts_ctx/_ts_check_role);
--   * ts_app hanya diberi EXECUTE fungsi ts_* (dipanggil ulang di akhir berkas);
--   * Foto pelamar disimpan di tabel file_blobs yang SUDAH ADA (bytea) dan
--     hanya dapat dibaca lewat ts_applicant_photo_read oleh Superadmin/Penguji
--     yang sedang login. Akun peserta ditolak (TS403).
--   * Semua perubahan data tercatat di audit_logs.
--
-- Tidak mengubah tabel, fungsi, atau data yang sudah berjalan. Tanpa data
-- contoh/palsu: tabel dibuat kosong.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 21) applicant_profiles - Profil Pelamar (dikelola Superadmin, dilihat Penguji)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applicant_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- A. Identitas & Biodata
  photo_path            text,                              -- referensi 'db:<uuid>' ke file_blobs
  full_name             varchar(150) NOT NULL,             -- nama lengkap (wajib)
  academic_title        varchar(100),                      -- gelar akademik/profesi
  nik                   varchar(16),                       -- NIK (16 digit bila diisi)
  place_of_birth        varchar(100),
  date_of_birth         date,
  gender                varchar(1)   CHECK (gender IN ('L', 'P')),
  religion              varchar(30),                       -- agama
  marital_status        varchar(30),                       -- status perkawinan
  address               text,                              -- alamat lengkap
  phone                 varchar(20),                       -- nomor HP/WhatsApp
  email                 varchar(150),

  -- B. Pendidikan
  last_education        varchar(100),                      -- pendidikan terakhir
  education_institution varchar(150),                      -- nama institusi
  study_program         varchar(100),                      -- program studi
  graduation_year       smallint     CHECK (graduation_year IS NULL OR (graduation_year BETWEEN 1960 AND 2100)),
  gpa                   numeric(4,2) CHECK (gpa IS NULL OR (gpa >= 0 AND gpa <= 4)),

  -- C. Informasi Profesi
  health_worker_type    varchar(80),                       -- jenis tenaga medis/tenaga kesehatan
  profession            varchar(100),                      -- profesi
  position              varchar(100),                      -- jabatan
  str_number            varchar(60),                       -- nomor STR
  str_expiry            date,                              -- masa berlaku STR
  work_experience       text,                              -- pengalaman kerja
  training_history      text,                              -- riwayat pelatihan & sertifikasi
  competencies          text,                              -- kompetensi / keahlian

  -- D. Informasi Pendaftaran
  formation_code        varchar(40),                       -- kode formasi yang dilamar
  formation_name        varchar(150),                      -- nama formasi yang dilamar
  placement_unit        varchar(150),                      -- unit penempatan yang dipilih
  registration_number   varchar(60),                       -- nomor registrasi pelamar
  additional_info       text,                              -- informasi tambahan

  created_by            uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at            timestamptz  NOT NULL DEFAULT now(),
  updated_at            timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_applicant_profiles_name
  ON applicant_profiles (lower(full_name));
CREATE INDEX IF NOT EXISTS ix_applicant_profiles_profession
  ON applicant_profiles (lower(profession));
CREATE INDEX IF NOT EXISTS ix_applicant_profiles_formation
  ON applicant_profiles (lower(formation_code));
CREATE INDEX IF NOT EXISTS ix_applicant_profiles_unit
  ON applicant_profiles (lower(placement_unit));
CREATE INDEX IF NOT EXISTS ix_applicant_profiles_nik
  ON applicant_profiles (nik);

-- Trigger updated_at (menggunakan set_updated_at() dari schema.sql).
DROP TRIGGER IF EXISTS trg_applicant_profiles_updated ON applicant_profiles;
CREATE TRIGGER trg_applicant_profiles_updated
  BEFORE UPDATE ON applicant_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- FUNGSI BACKEND ts_applicant_* (SECURITY DEFINER, RBAC di dalam database)
-- ============================================================================

-- _ts_photo_url: URL foto pelamar dari referensi tersimpan (mirip _ts_avatar_url).
CREATE OR REPLACE FUNCTION _ts_photo_url(p_path text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF p_path IS NULL OR p_path = '' THEN RETURN NULL; END IF;
  IF p_path LIKE 'http://%' OR p_path LIKE 'https://%' THEN RETURN p_path; END IF;
  IF p_path LIKE 'db:%' THEN RETURN '/api/applicant-blob/' || substring(p_path from 4); END IF;
  RETURN '/api/applicant-blob/' || regexp_replace(p_path, '^local:', '');
END;
$fn$;

-- Daftar pelamar (kartu) untuk Superadmin & Penguji (read-only).
-- Pencarian q: nama, NIK, profesi, kode/nama formasi, unit penempatan,
-- nomor registrasi. Filter: profesi, formasi (kode), unit penempatan.
CREATE OR REPLACE FUNCTION ts_applicants_list(p_token uuid, p_q text, p_profession text,
  p_formation text, p_unit text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
  v_q text; v_prof text; v_form text; v_unit text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);

  v_q    := NULLIF(lower(btrim(COALESCE(p_q, ''))), '');
  v_prof := NULLIF(btrim(COALESCE(p_profession, '')), '');
  v_form := NULLIF(btrim(COALESCE(p_formation, '')), '');
  v_unit := NULLIF(btrim(COALESCE(p_unit, '')), '');
  v_page := GREATEST(1, COALESCE(p_page, 1));
  v_per  := LEAST(60, GREATEST(6, COALESCE(p_per_page, 12)));

  SELECT count(*)::int INTO v_total
  FROM applicant_profiles a
  WHERE (v_q IS NULL
         OR lower(a.full_name) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.nik, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.profession, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.health_worker_type, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.formation_code, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.formation_name, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.placement_unit, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(a.registration_number, '')) LIKE '%' || v_q || '%')
    AND (v_prof IS NULL OR a.profession = v_prof)
    AND (v_form IS NULL OR a.formation_code = v_form)
    AND (v_unit IS NULL OR a.placement_unit = v_unit);

  SELECT COALESCE(jsonb_agg(rowj ORDER BY rowj ->> 'full_name', rowj ->> 'id'), '[]'::jsonb) INTO v_rows FROM (
    SELECT a.id, a.full_name, a.academic_title, a.health_worker_type, a.profession, a.position,
           a.formation_code, a.formation_name, a.placement_unit, a.registration_number,
           a.photo_path, a.created_at, a.updated_at
    FROM applicant_profiles a
    WHERE (v_q IS NULL
           OR lower(a.full_name) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.nik, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.profession, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.health_worker_type, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.formation_code, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.formation_name, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.placement_unit, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(a.registration_number, '')) LIKE '%' || v_q || '%')
      AND (v_prof IS NULL OR a.profession = v_prof)
      AND (v_form IS NULL OR a.formation_code = v_form)
      AND (v_unit IS NULL OR a.placement_unit = v_unit)
    ORDER BY lower(a.full_name), a.id
    LIMIT v_per OFFSET (v_page - 1) * v_per) q,
    LATERAL (SELECT to_jsonb(q) || jsonb_build_object('photo_url', _ts_photo_url(q.photo_path)) AS rowj) l;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

-- Opsi filter (profesi, formasi, unit) untuk Superadmin & Penguji.
CREATE OR REPLACE FUNCTION ts_applicants_filters(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_prof jsonb; v_form jsonb; v_unit jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);

  SELECT COALESCE(jsonb_agg(t ORDER BY t), '[]'::jsonb) INTO v_prof FROM (
    SELECT DISTINCT btrim(profession) AS t FROM applicant_profiles
    WHERE profession IS NOT NULL AND btrim(profession) <> '') s;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.code, x.name), '[]'::jsonb) INTO v_form FROM (
    SELECT DISTINCT btrim(formation_code) AS code, btrim(formation_name) AS name
    FROM applicant_profiles
    WHERE (formation_code IS NOT NULL AND btrim(formation_code) <> '')
       OR (formation_name IS NOT NULL AND btrim(formation_name) <> '')) x;

  SELECT COALESCE(jsonb_agg(t ORDER BY t), '[]'::jsonb) INTO v_unit FROM (
    SELECT DISTINCT btrim(placement_unit) AS t FROM applicant_profiles
    WHERE placement_unit IS NOT NULL AND btrim(placement_unit) <> '') s;

  RETURN jsonb_build_object('professions', v_prof, 'formations', v_form, 'units', v_unit);
END;
$fn$;

-- Detail lengkap satu pelamar untuk Superadmin & Penguji (read-only).
CREATE OR REPLACE FUNCTION ts_applicant_get(p_token uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_a applicant_profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'ID pelamar tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  SELECT * INTO v_a FROM applicant_profiles WHERE id = p_id;
  IF v_a.id IS NULL THEN
    RAISE EXCEPTION 'Profil pelamar tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  RETURN jsonb_build_object('profile', to_jsonb(v_a) || jsonb_build_object(
    'photo_url', _ts_photo_url(v_a.photo_path)));
END;
$fn$;

-- Normalisasi body JSON create/update (trim + batas panjang). Field opsional
-- dikosongkan bila string kosong; full_name wajib divalidasi pemanggil.
CREATE OR REPLACE FUNCTION _ts_applicant_body(p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  RETURN jsonb_build_object(
    'full_name',            left(btrim(COALESCE(p_body ->> 'full_name', '')), 150),
    'academic_title',       NULLIF(left(btrim(COALESCE(p_body ->> 'academic_title', '')), 100), ''),
    'nik',                  NULLIF(left(btrim(COALESCE(p_body ->> 'nik', '')), 16), ''),
    'place_of_birth',       NULLIF(left(btrim(COALESCE(p_body ->> 'place_of_birth', '')), 100), ''),
    'date_of_birth',        NULLIF(btrim(COALESCE(p_body ->> 'date_of_birth', '')), ''),
    'gender',               NULLIF(upper(btrim(COALESCE(p_body ->> 'gender', ''))), ''),
    'religion',             NULLIF(left(btrim(COALESCE(p_body ->> 'religion', '')), 30), ''),
    'marital_status',       NULLIF(left(btrim(COALESCE(p_body ->> 'marital_status', '')), 30), ''),
    'address',              NULLIF(btrim(COALESCE(p_body ->> 'address', '')), ''),
    'phone',                NULLIF(left(btrim(COALESCE(p_body ->> 'phone', '')), 20), ''),
    'email',                NULLIF(left(btrim(COALESCE(p_body ->> 'email', '')), 150), ''),
    'last_education',       NULLIF(left(btrim(COALESCE(p_body ->> 'last_education', '')), 100), ''),
    'education_institution', NULLIF(left(btrim(COALESCE(p_body ->> 'education_institution', '')), 150), ''),
    'study_program',        NULLIF(left(btrim(COALESCE(p_body ->> 'study_program', '')), 100), ''),
    'graduation_year',      NULLIF(btrim(COALESCE(p_body ->> 'graduation_year', '')), ''),
    'gpa',                  NULLIF(btrim(COALESCE(p_body ->> 'gpa', '')), ''),
    'health_worker_type',   NULLIF(left(btrim(COALESCE(p_body ->> 'health_worker_type', '')), 80), ''),
    'profession',           NULLIF(left(btrim(COALESCE(p_body ->> 'profession', '')), 100), ''),
    'position',             NULLIF(left(btrim(COALESCE(p_body ->> 'position', '')), 100), ''),
    'str_number',           NULLIF(left(btrim(COALESCE(p_body ->> 'str_number', '')), 60), ''),
    'str_expiry',           NULLIF(btrim(COALESCE(p_body ->> 'str_expiry', '')), ''),
    'work_experience',      NULLIF(btrim(COALESCE(p_body ->> 'work_experience', '')), ''),
    'training_history',     NULLIF(btrim(COALESCE(p_body ->> 'training_history', '')), ''),
    'competencies',         NULLIF(btrim(COALESCE(p_body ->> 'competencies', '')), ''),
    'formation_code',       NULLIF(left(btrim(COALESCE(p_body ->> 'formation_code', '')), 40), ''),
    'formation_name',       NULLIF(left(btrim(COALESCE(p_body ->> 'formation_name', '')), 150), ''),
    'placement_unit',       NULLIF(left(btrim(COALESCE(p_body ->> 'placement_unit', '')), 150), ''),
    'registration_number',  NULLIF(left(btrim(COALESCE(p_body ->> 'registration_number', '')), 60), ''),
    'additional_info',      NULLIF(btrim(COALESCE(p_body ->> 'additional_info', '')), ''));
END;
$fn$;

-- Validasi isi profil pelamar (field opsional: tervalidasi HANYA bila diisi).
CREATE OR REPLACE FUNCTION _ts_applicant_validate(p_new jsonb)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_date date; v_year int; v_gpa numeric;
BEGIN
  IF COALESCE(p_new ->> 'full_name', '') = '' THEN
    RAISE EXCEPTION 'Nama lengkap pelamar wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  IF p_new ->> 'nik' IS NOT NULL AND p_new ->> 'nik' !~ '^\d{16}$' THEN
    RAISE EXCEPTION 'NIK harus tepat 16 digit angka.' USING ERRCODE = 'TS400';
  END IF;
  IF p_new ->> 'gender' IS NOT NULL AND p_new ->> 'gender' NOT IN ('L', 'P') THEN
    RAISE EXCEPTION 'Jenis kelamin harus L atau P.' USING ERRCODE = 'TS400';
  END IF;
  IF p_new ->> 'phone' IS NOT NULL AND p_new ->> 'phone' !~ '^\+?\d{8,16}$' THEN
    RAISE EXCEPTION 'Nomor HP tidak valid (8-16 digit, boleh diawali +).' USING ERRCODE = 'TS400';
  END IF;
  IF p_new ->> 'email' IS NOT NULL AND p_new ->> 'email' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Format email tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  IF p_new ->> 'date_of_birth' IS NOT NULL THEN
    BEGIN
      v_date := (p_new ->> 'date_of_birth')::date;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Tanggal lahir harus berformat YYYY-MM-DD.' USING ERRCODE = 'TS400';
    END;
    IF v_date > now() THEN
      RAISE EXCEPTION 'Tanggal lahir tidak boleh di masa depan.' USING ERRCODE = 'TS400';
    END IF;
  END IF;
  IF p_new ->> 'str_expiry' IS NOT NULL THEN
    BEGIN
      v_date := (p_new ->> 'str_expiry')::date;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Masa berlaku STR harus berformat YYYY-MM-DD.' USING ERRCODE = 'TS400';
    END;
  END IF;
  IF p_new ->> 'graduation_year' IS NOT NULL THEN
    BEGIN
      v_year := (p_new ->> 'graduation_year')::int;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Tahun lulus harus berupa angka.' USING ERRCODE = 'TS400';
    END;
    IF v_year < 1960 OR v_year > 2100 THEN
      RAISE EXCEPTION 'Tahun lulus harus di antara 1960 dan 2100.' USING ERRCODE = 'TS400';
    END IF;
  END IF;
  IF p_new ->> 'gpa' IS NOT NULL THEN
    BEGIN
      v_gpa := (p_new ->> 'gpa')::numeric;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'IPK harus berupa angka.' USING ERRCODE = 'TS400';
    END;
    IF v_gpa < 0 OR v_gpa > 4 THEN
      RAISE EXCEPTION 'IPK harus di antara 0 dan 4.' USING ERRCODE = 'TS400';
    END IF;
  END IF;
END;
$fn$;

-- Tambah profil pelamar (khusus Superadmin).
CREATE OR REPLACE FUNCTION ts_applicant_create(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_new jsonb; v_id uuid; v_a applicant_profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  v_new := _ts_applicant_body(p_body);
  PERFORM _ts_applicant_validate(v_new);

  INSERT INTO applicant_profiles (
    full_name, academic_title, nik, place_of_birth, date_of_birth, gender,
    religion, marital_status, address, phone, email,
    last_education, education_institution, study_program, graduation_year, gpa,
    health_worker_type, profession, position, str_number, str_expiry,
    work_experience, training_history, competencies,
    formation_code, formation_name, placement_unit, registration_number,
    additional_info, created_by
  ) VALUES (
    v_new ->> 'full_name', v_new ->> 'academic_title', v_new ->> 'nik',
    v_new ->> 'place_of_birth',
    (v_new ->> 'date_of_birth')::date, v_new ->> 'gender',
    v_new ->> 'religion', v_new ->> 'marital_status', v_new ->> 'address',
    v_new ->> 'phone', v_new ->> 'email',
    v_new ->> 'last_education', v_new ->> 'education_institution',
    v_new ->> 'study_program',
    NULLIF(v_new ->> 'graduation_year', '')::smallint,
    NULLIF(v_new ->> 'gpa', '')::numeric,
    v_new ->> 'health_worker_type', v_new ->> 'profession', v_new ->> 'position',
    v_new ->> 'str_number', (v_new ->> 'str_expiry')::date,
    v_new ->> 'work_experience', v_new ->> 'training_history', v_new ->> 'competencies',
    v_new ->> 'formation_code', v_new ->> 'formation_name', v_new ->> 'placement_unit',
    v_new ->> 'registration_number', v_new ->> 'additional_info', v_ctx.user_id
  ) RETURNING * INTO v_a;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_CREATED', 'applicant_profile', v_a.id::text,
    'Profil pelamar "' || v_a.full_name || '" ditambahkan.', NULL,
    jsonb_build_object('full_name', v_a.full_name, 'formation_code', v_a.formation_code,
                       'placement_unit', v_a.placement_unit), p_ip, p_ua);

  RETURN jsonb_build_object('profile', to_jsonb(v_a) || jsonb_build_object(
    'photo_url', _ts_photo_url(v_a.photo_path)));
END;
$fn$;

-- Ubah profil pelamar (khusus Superadmin). Audit memuat selisih lama vs baru.
CREATE OR REPLACE FUNCTION ts_applicant_update(p_token uuid, p_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_old applicant_profiles%ROWTYPE; v_new jsonb; v_a applicant_profiles%ROWTYPE;
  v_diff jsonb; v_photo_keep text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'ID pelamar tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  SELECT * INTO v_old FROM applicant_profiles WHERE id = p_id;
  IF v_old.id IS NULL THEN
    RAISE EXCEPTION 'Profil pelamar tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  v_new := _ts_applicant_body(p_body);
  PERFORM _ts_applicant_validate(v_new);

  -- Foto tidak diubah lewat endpoint ini (ada endpoint foto terpisah):
  -- photo_path lama dipertahankan apa pun isian body.
  v_photo_keep := v_old.photo_path;

  UPDATE applicant_profiles SET
    full_name            = v_new ->> 'full_name',
    academic_title       = v_new ->> 'academic_title',
    nik                  = v_new ->> 'nik',
    place_of_birth       = v_new ->> 'place_of_birth',
    date_of_birth        = (v_new ->> 'date_of_birth')::date,
    gender               = v_new ->> 'gender',
    religion             = v_new ->> 'religion',
    marital_status       = v_new ->> 'marital_status',
    address              = v_new ->> 'address',
    phone                = v_new ->> 'phone',
    email                = v_new ->> 'email',
    last_education       = v_new ->> 'last_education',
    education_institution = v_new ->> 'education_institution',
    study_program        = v_new ->> 'study_program',
    graduation_year      = NULLIF(v_new ->> 'graduation_year', '')::smallint,
    gpa                  = NULLIF(v_new ->> 'gpa', '')::numeric,
    health_worker_type   = v_new ->> 'health_worker_type',
    profession           = v_new ->> 'profession',
    position             = v_new ->> 'position',
    str_number           = v_new ->> 'str_number',
    str_expiry           = (v_new ->> 'str_expiry')::date,
    work_experience      = v_new ->> 'work_experience',
    training_history     = v_new ->> 'training_history',
    competencies         = v_new ->> 'competencies',
    formation_code       = v_new ->> 'formation_code',
    formation_name       = v_new ->> 'formation_name',
    placement_unit       = v_new ->> 'placement_unit',
    registration_number  = v_new ->> 'registration_number',
    additional_info      = v_new ->> 'additional_info',
    photo_path           = v_photo_keep
  WHERE id = p_id
  RETURNING * INTO v_a;

  v_diff := _ts_json_diff(
    jsonb_build_object(
      'full_name', v_old.full_name, 'academic_title', v_old.academic_title,
      'nik', v_old.nik, 'place_of_birth', v_old.place_of_birth,
      'date_of_birth', v_old.date_of_birth, 'gender', v_old.gender,
      'religion', v_old.religion, 'marital_status', v_old.marital_status,
      'address', v_old.address, 'phone', v_old.phone, 'email', v_old.email,
      'last_education', v_old.last_education, 'education_institution', v_old.education_institution,
      'study_program', v_old.study_program, 'graduation_year', v_old.graduation_year,
      'gpa', v_old.gpa, 'health_worker_type', v_old.health_worker_type,
      'profession', v_old.profession, 'position', v_old.position,
      'str_number', v_old.str_number, 'str_expiry', v_old.str_expiry,
      'work_experience', v_old.work_experience, 'training_history', v_old.training_history,
      'competencies', v_old.competencies, 'formation_code', v_old.formation_code,
      'formation_name', v_old.formation_name, 'placement_unit', v_old.placement_unit,
      'registration_number', v_old.registration_number, 'additional_info', v_old.additional_info),
    jsonb_build_object(
      'full_name', v_a.full_name, 'academic_title', v_a.academic_title,
      'nik', v_a.nik, 'place_of_birth', v_a.place_of_birth,
      'date_of_birth', v_a.date_of_birth, 'gender', v_a.gender,
      'religion', v_a.religion, 'marital_status', v_a.marital_status,
      'address', v_a.address, 'phone', v_a.phone, 'email', v_a.email,
      'last_education', v_a.last_education, 'education_institution', v_a.education_institution,
      'study_program', v_a.study_program, 'graduation_year', v_a.graduation_year,
      'gpa', v_a.gpa, 'health_worker_type', v_a.health_worker_type,
      'profession', v_a.profession, 'position', v_a.position,
      'str_number', v_a.str_number, 'str_expiry', v_a.str_expiry,
      'work_experience', v_a.work_experience, 'training_history', v_a.training_history,
      'competencies', v_a.competencies, 'formation_code', v_a.formation_code,
      'formation_name', v_a.formation_name, 'placement_unit', v_a.placement_unit,
      'registration_number', v_a.registration_number, 'additional_info', v_a.additional_info));

  IF v_diff <> '{}'::jsonb THEN
    PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_UPDATED', 'applicant_profile', v_a.id::text,
      'Profil pelamar "' || v_a.full_name || '" diperbarui (' ||
      array_to_string(ARRAY(SELECT jsonb_object_keys(v_diff)), ', ') || ').',
      v_diff, NULL, p_ip, p_ua);
  END IF;

  RETURN jsonb_build_object('profile', to_jsonb(v_a) || jsonb_build_object(
    'photo_url', _ts_photo_url(v_a.photo_path)));
END;
$fn$;

-- Hapus profil pelamar (khusus Superadmin). Foto ikut dihapus dari file_blobs.
CREATE OR REPLACE FUNCTION ts_applicant_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_old applicant_profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'ID pelamar tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  SELECT * INTO v_old FROM applicant_profiles WHERE id = p_id;
  IF v_old.id IS NULL THEN
    RAISE EXCEPTION 'Profil pelamar tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  DELETE FROM applicant_profiles WHERE id = p_id;
  IF v_old.photo_path IS NOT NULL AND v_old.photo_path LIKE 'db:%' THEN
    BEGIN
      DELETE FROM file_blobs WHERE id = (substring(v_old.photo_path from 4))::uuid;
    EXCEPTION WHEN OTHERS THEN
      NULL; -- blob sudah tidak ada; penghapusan profil tetap berhasil
    END;
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_DELETED', 'applicant_profile', v_old.id::text,
    'Profil pelamar "' || v_old.full_name || '" dihapus.',
    jsonb_build_object('full_name', v_old.full_name, 'formation_code', v_old.formation_code,
                       'placement_unit', v_old.placement_unit), NULL, p_ip, p_ua);

  RETURN jsonb_build_object('deleted', true);
END;
$fn$;

-- Unggah / ganti foto pelamar (khusus Superadmin). Disimpan di file_blobs (bytea);
-- referensi 'db:<uuid>' disimpan pada photo_path. Blob lama dihapus.
CREATE OR REPLACE FUNCTION ts_applicant_photo_upload(p_token uuid, p_id uuid, p_filename text,
  p_mime text, p_data_base64 text, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_mime text; v_bytes bytea; v_max_mb int;
  v_old text; v_blob_id uuid; v_path text; v_a applicant_profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'ID pelamar tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  IF p_data_base64 IS NULL OR p_data_base64 = '' THEN
    RAISE EXCEPTION 'Berkas foto wajib dipilih (kolom "photo").' USING ERRCODE = 'TS400';
  END IF;
  SELECT * INTO v_a FROM applicant_profiles WHERE id = p_id;
  IF v_a.id IS NULL THEN
    RAISE EXCEPTION 'Profil pelamar tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  v_mime := lower(COALESCE(p_mime, ''));
  IF v_mime NOT IN ('image/jpeg', 'image/jpg', 'image/png') THEN
    RAISE EXCEPTION 'Format foto harus JPG, JPEG, atau PNG.' USING ERRCODE = 'TS400';
  END IF;

  v_max_mb := COALESCE((SELECT (value)::int FROM system_settings WHERE key = 'avatar_max_mb'), 2);
  IF v_max_mb IS NULL OR v_max_mb < 1 THEN v_max_mb := 2; END IF;

  BEGIN
    v_bytes := decode(p_data_base64, 'base64');
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Data unggahan tidak valid.' USING ERRCODE = 'TS400';
  END;
  IF octet_length(v_bytes) > v_max_mb * 1024 * 1024 THEN
    RAISE EXCEPTION 'Ukuran foto maksimal % MB.', v_max_mb USING ERRCODE = 'TS413';
  END IF;

  v_old := v_a.photo_path;
  v_mime := CASE WHEN v_mime = 'image/png' THEN 'image/png' ELSE 'image/jpeg' END;
  INSERT INTO file_blobs (mime_type, content) VALUES (v_mime, v_bytes)
  RETURNING id INTO v_blob_id;
  v_path := 'db:' || v_blob_id::text;
  UPDATE applicant_profiles SET photo_path = v_path WHERE id = p_id
  RETURNING * INTO v_a;

  IF v_old IS NOT NULL AND v_old LIKE 'db:%' AND v_old <> v_path THEN
    BEGIN
      DELETE FROM file_blobs WHERE id = (substring(v_old from 4))::uuid;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_PHOTO_UPDATED', 'applicant_profile', v_a.id::text,
    'Foto pelamar "' || v_a.full_name || '" diperbarui (' || COALESCE(p_filename, 'foto') || ', ' ||
    round(octet_length(v_bytes) / 1024.0) || ' KB).', NULL, NULL, p_ip, p_ua);

  RETURN jsonb_build_object('photo_path', v_path, 'photo_url', '/api/applicant-blob/' || v_blob_id::text);
END;
$fn$;

-- Baca foto pelamar dengan pemeriksaan hak akses.
-- Superadmin & Penguji yang login boleh membaca; akun peserta dan sesi tanpa
-- otorisasi DITOLAK. Mengembalikan base64 (tidak pernah publik).
CREATE OR REPLACE FUNCTION ts_applicant_photo_read(p_token uuid, p_ref text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_id uuid; v_row record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);

  IF p_ref LIKE 'db:%' THEN p_ref := substring(p_ref from 4); END IF;
  IF p_ref IS NULL OR p_ref !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RAISE EXCEPTION 'ID berkas tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  v_id := p_ref::uuid;

  SELECT mime_type, encode(content, 'base64') AS b64 INTO v_row FROM file_blobs WHERE id = v_id;
  IF v_row.mime_type IS NULL THEN
    RAISE EXCEPTION 'Foto tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  RETURN jsonb_build_object('mime_type', v_row.mime_type, 'data', v_row.b64);
END;
$fn$;

-- ============================================================================
-- PENGUNCIAN HAK AKSES ts_app UNTUK FUNGSI BARU
-- (REVOKE dari PUBLIC + GRANT EXECUTE ke ts_app, konsisten dengan backend.sql)
-- ============================================================================
SELECT ts_grant_app_role();
