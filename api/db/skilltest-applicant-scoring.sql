-- ============================================================================
-- TEST-SKILL - Migrasi Modul "Skill Test Pelamar" (Seleksi SDM Kesehatan)
-- Dinas Kesehatan Kabupaten Kutai Kartanegara
-- ----------------------------------------------------------------------------
-- Menambahkan alur penilaian SKILL TEST untuk PELAMAR (applicant_profiles):
--   * Satu pelamar dinilai oleh MAKSIMAL 3 penguji per jenis/kategori test.
--   * Setiap penguji memiliki lembar penilaian (skilltest_scores) yang
--     TERPISAH dan INDEPENDEN - tidak saling menimpa.
--   * Penyimpanan atomik + row locking (SELECT ... FOR UPDATE) sehingga aman
--     ketika ketiga penguji menginput nilai secara bersamaan.
--   * Constraint UNIQUE pada kombinasi (pelamar, jenis test, penguji)
--     mencegah duplikasi penilaian.
--   * Kalkulasi otomatis: total per penguji (bobot komponen), rata-rata
--     seluruh penguji yang SUDAH FINALISASI (pembagi = jumlah finalisasi,
--     bukan jumlah penugasan), status progres, dan status final.
--   * Data pelaksanaan resmi (tanggal, jam mulai/selesai, lokasi, ruangan)
--     dikelola Superadmin dan otomatis terhubung ke form penilaian, rekap,
--     serta laporan PDF individual. Zona waktu pelaksanaan: Asia/Makassar
--     (WITA) - tanggal/jam disimpan apa adanya (wall clock WITA).
--   * Seluruh fungsi SECURITY DEFINER dengan RBAC divalidasi DI DALAM
--     database (_ts_ctx/_ts_check_role) dan seluruh perubahan tercatat di
--     audit_logs.
--
-- IDEMPOTEN: aman dijalankan berulang. Tidak mengubah tabel/fungsi lama.
-- Dijalankan otomatis oleh `npm run migrate` (lihat api/db/migrate.js).
-- Tanpa data dummy: tabel dibuat kosong (jenis test default di-insert hanya
-- bila tabel kosong, sebagai katalog minimal yang bisa diubah Superadmin).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 22) skilltest_types - Kategori/jenis skill test (mis. Praktik Klinis,
--     OSCE, Wawancara). Dikelola Superadmin; standar kelulusan per jenis.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_types (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             varchar(40)  NOT NULL,
  name             varchar(120) NOT NULL,
  description      text,
  passing_standard numeric(5,2) NOT NULL DEFAULT 75
                   CHECK (passing_standard >= 0 AND passing_standard <= 100),
  order_no         integer      NOT NULL DEFAULT 1,
  is_active        boolean      NOT NULL DEFAULT true,
  created_at       timestamptz  NOT NULL DEFAULT now(),
  updated_at       timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_skilltest_types_code ON skilltest_types (lower(code));
CREATE INDEX IF NOT EXISTS ix_stt_active ON skilltest_types (is_active, order_no);

-- ---------------------------------------------------------------------------
-- 23) skilltest_components - Komponen penilaian (instrumen) per jenis test.
--     Bobot dalam persen; total bobot komponen AKTIF harus 100 saat
--     penyimpanan/finalisasi nilai (divalidasi di fungsi simpan).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_components (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_type_id  uuid NOT NULL REFERENCES skilltest_types(id) ON DELETE CASCADE,
  name          varchar(150) NOT NULL,
  indicator     text,                       -- indikator/keterangan komponen
  max_score     numeric(5,2) NOT NULL CHECK (max_score > 0),
  weight        numeric(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  order_no      integer      NOT NULL DEFAULT 1,
  is_active     boolean      NOT NULL DEFAULT true,
  created_at    timestamptz  NOT NULL DEFAULT now(),
  updated_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_skilltest_components ON skilltest_components (test_type_id, lower(name));
CREATE INDEX IF NOT EXISTS ix_stc_type ON skilltest_components (test_type_id);

-- ---------------------------------------------------------------------------
-- 24) skilltest_schedules - Pelaksanaan RESMI per (pelamar, jenis test).
--     Dikelola Superadmin. Waktu disimpan sebagai tanggal/jam lokal WITA.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_schedules (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id   uuid NOT NULL REFERENCES applicant_profiles(id) ON DELETE CASCADE,
  test_type_id   uuid NOT NULL REFERENCES skilltest_types(id),
  scheduled_date date        NOT NULL,
  start_time     time,
  end_time       time,
  location       varchar(150),
  room           varchar(100),
  notes          text,
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_skilltest_schedules UNIQUE (applicant_id, test_type_id),
  CONSTRAINT ck_skilltest_sched_range
    CHECK (end_time IS NULL OR start_time IS NULL OR end_time > start_time)
);
CREATE INDEX IF NOT EXISTS ix_sts_date ON skilltest_schedules (scheduled_date);

-- ---------------------------------------------------------------------------
-- 25) skilltest_assignments - Penugasan penguji per (pelamar, jenis test).
--     MAKSIMAL 3 penguji aktif per (pelamar, jenis test) - divalidasi trigger.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_assignments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id  uuid NOT NULL REFERENCES applicant_profiles(id) ON DELETE CASCADE,
  test_type_id  uuid NOT NULL REFERENCES skilltest_types(id),
  examiner_id   uuid NOT NULL REFERENCES examiners(id) ON DELETE CASCADE,
  assigned_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_skilltest_assignments UNIQUE (applicant_id, test_type_id, examiner_id)
);
CREATE INDEX IF NOT EXISTS ix_sta_examiner ON skilltest_assignments (examiner_id);
CREATE INDEX IF NOT EXISTS ix_sta_applicant ON skilltest_assignments (applicant_id, test_type_id);

-- Trigger: maksimal 3 penguji aktif per (pelamar, jenis test).
CREATE OR REPLACE FUNCTION _ts_skilltest_max3()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_cnt int;
BEGIN
  SELECT count(*) INTO v_cnt FROM skilltest_assignments
  WHERE applicant_id = NEW.applicant_id AND test_type_id = NEW.test_type_id
    AND (TG_OP = 'INSERT' OR id <> NEW.id);
  IF v_cnt >= 3 THEN
    RAISE EXCEPTION 'Maksimal 3 penguji per pelamar per jenis skill test (sudah ada % penguji).', v_cnt
      USING ERRCODE = 'TS409';
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_skilltest_assignments_max3 ON skilltest_assignments;
CREATE TRIGGER trg_skilltest_assignments_max3
  BEFORE INSERT OR UPDATE ON skilltest_assignments
  FOR EACH ROW EXECUTE FUNCTION _ts_skilltest_max3();

-- ---------------------------------------------------------------------------
-- 26) skilltest_scores - Lembar penilaian INDEPENDEN per penguji.
--     SATU lembar per penugasan (UNIQUE assignment_id) dan per kombinasi
--     (pelamar, jenis test, penguji) - tidak ada penimpaan antar penguji.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_scores (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id         uuid NOT NULL UNIQUE REFERENCES skilltest_assignments(id) ON DELETE CASCADE,
  applicant_id          uuid NOT NULL REFERENCES applicant_profiles(id) ON DELETE CASCADE,
  test_type_id          uuid NOT NULL REFERENCES skilltest_types(id),
  examiner_id           uuid NOT NULL REFERENCES examiners(id) ON DELETE CASCADE,
  status                varchar(20) NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft', 'finalized')),
  total_score           numeric(5,2),
  notes                 text,                        -- kesimpulan/catatan penguji
  is_finalized          boolean NOT NULL DEFAULT false,
  finalized_at          timestamptz,
  correction_authorized boolean NOT NULL DEFAULT false,
  correction_reason     text,
  correction_count      integer NOT NULL DEFAULT 0,
  last_saved_at         timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_skilltest_scores_triplet UNIQUE (applicant_id, test_type_id, examiner_id)
);
CREATE INDEX IF NOT EXISTS ix_stscore_applicant ON skilltest_scores (applicant_id, test_type_id);
CREATE INDEX IF NOT EXISTS ix_stscore_examiner ON skilltest_scores (examiner_id);

-- ---------------------------------------------------------------------------
-- 27) skilltest_score_items - Nilai per komponen (snapshot instrumen saat
--     disimpan, pola yang sama dengan assessment_details pada modul peserta).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_score_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  score_id       uuid NOT NULL REFERENCES skilltest_scores(id) ON DELETE CASCADE,
  component_id   uuid NOT NULL REFERENCES skilltest_components(id),
  component_name varchar(150) NOT NULL,
  indicator      text,
  weight         numeric(5,2) NOT NULL,
  max_score      numeric(5,2) NOT NULL,
  score          numeric(5,2) NOT NULL CHECK (score >= 0),
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_skilltest_score_items UNIQUE (score_id, component_id)
);
CREATE INDEX IF NOT EXISTS ix_stitems_score ON skilltest_score_items (score_id);

-- Komponen yang sudah dipakai dalam penilaian tidak boleh dihapus/dinonaktifkan
-- (menjaga integritas snapshot instrumen).
CREATE OR REPLACE FUNCTION _ts_skilltest_component_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_used int;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT count(*) INTO v_used FROM skilltest_score_items WHERE component_id = OLD.id;
    IF v_used > 0 THEN
      RAISE EXCEPTION 'Komponen "%" sudah dipakai dalam % penilaian dan tidak dapat dihapus. Nonaktifkan komponen baru melalui penggantian instrumen.', OLD.name, v_used
        USING ERRCODE = 'TS409';
    END IF;
    RETURN OLD;
  ELSE
    IF NEW.is_active = false THEN
      SELECT count(*) INTO v_used FROM skilltest_score_items WHERE component_id = NEW.id;
      IF v_used > 0 THEN
        RAISE EXCEPTION 'Komponen "%" sudah dipakai dalam penilaian dan tidak dapat dinonaktifkan.', NEW.name
          USING ERRCODE = 'TS409';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_skilltest_component_guard ON skilltest_components;
CREATE TRIGGER trg_skilltest_component_guard
  BEFORE DELETE OR UPDATE ON skilltest_components
  FOR EACH ROW EXECUTE FUNCTION _ts_skilltest_component_guard();

-- ---------------------------------------------------------------------------
-- 28) skilltest_results - Rekap hasil otomatis per (pelamar, jenis test).
--     Diproses atomik (row lock) setiap kali nilai disimpan/finalisasi/
--     penugasan berubah. average_is_final = seluruh penguji yang ditugaskan
--     telah finalisasi ATAU Superadmin menetapkan final manual (force).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skilltest_results (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id       uuid NOT NULL REFERENCES applicant_profiles(id) ON DELETE CASCADE,
  test_type_id       uuid NOT NULL REFERENCES skilltest_types(id),
  assigned_count     integer     NOT NULL DEFAULT 0,
  finalized_count    integer     NOT NULL DEFAULT 0,
  draft_count        integer     NOT NULL DEFAULT 0,
  total_of_finalized numeric(7,2) NOT NULL DEFAULT 0,
  average_score      numeric(5,2),
  average_is_final   boolean     NOT NULL DEFAULT false,
  status             varchar(20) NOT NULL DEFAULT 'belum_dinilai'
                     CHECK (status IN ('belum_dinilai','sedang_dinilai','sebagian_selesai','seluruh_selesai')),
  passing_standard   numeric(5,2) NOT NULL DEFAULT 75,
  final_outcome      varchar(20)
                     CHECK (final_outcome IS NULL OR final_outcome IN ('kompeten','belum_kompeten')),
  force_finalized    boolean     NOT NULL DEFAULT false,
  forced_by          uuid REFERENCES users(id) ON DELETE SET NULL,
  forced_at          timestamptz,
  forced_reason      text,
  last_recalc_at     timestamptz NOT NULL DEFAULT now(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_skilltest_results UNIQUE (applicant_id, test_type_id)
);
CREATE INDEX IF NOT EXISTS ix_stresults_status ON skilltest_results (status);
CREATE INDEX IF NOT EXISTS ix_stresults_applicant ON skilltest_results (applicant_id, test_type_id);

DROP TRIGGER IF EXISTS trg_skilltest_results_updated ON skilltest_results;
CREATE TRIGGER trg_skilltest_results_updated
  BEFORE UPDATE ON skilltest_results FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_skilltest_scores_updated ON skilltest_scores;
CREATE TRIGGER trg_skilltest_scores_updated
  BEFORE UPDATE ON skilltest_scores FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_skilltest_assignments_updated ON skilltest_assignments;
CREATE TRIGGER trg_skilltest_assignments_updated
  BEFORE UPDATE ON skilltest_assignments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_skilltest_schedules_updated ON skilltest_schedules;
CREATE TRIGGER trg_skilltest_schedules_updated
  BEFORE UPDATE ON skilltest_schedules FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_skilltest_types_updated ON skilltest_types;
CREATE TRIGGER trg_skilltest_types_updated
  BEFORE UPDATE ON skilltest_types FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_skilltest_components_updated ON skilltest_components;
CREATE TRIGGER trg_skilltest_components_updated
  BEFORE UPDATE ON skilltest_components FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- KALKULASI OTOMATIS (inti akurasi nilai)
-- ============================================================================
-- _ts_skilltest_recalc: hitung ulang baris skilltest_results untuk satu
-- kombinasi (pelamar, jenis test) secara ATOMIK:
--   * mengunci baris hasil (FOR UPDATE) agar penulisan bersamaan dari beberapa
--     penguji tidak saling menimpa (diserialisasi per kombinasi);
--   * pembagi rata-rata = JUMLAH PENGUJI YANG SUDAH FINALISASI;
--   * is_final = seluruh penguji yang ditugaskan telah finalisasi (dan ada
--     penugasan) ATAU Superadmin menetapkan final manual;
--   * final_outcome hanya diisi saat is_final (kompeten/belum_kompeten).
-- Pembulatan: round(x, 2) - klasik (half away from zero), 2 desimal.
CREATE OR REPLACE FUNCTION _ts_skilltest_recalc(p_applicant uuid, p_test_type uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_assigned int; v_finalized int; v_draft int;
  v_total numeric; v_avg numeric; v_is_final boolean;
  v_status text; v_standard numeric; v_outcome text; v_res record;
BEGIN
  IF p_applicant IS NULL OR p_test_type IS NULL THEN
    RAISE EXCEPTION 'Pelamar dan jenis skill test wajib diisi untuk kalkulasi.' USING ERRCODE = 'TS400';
  END IF;

  INSERT INTO skilltest_results (applicant_id, test_type_id)
  VALUES (p_applicant, p_test_type)
  ON CONFLICT (applicant_id, test_type_id) DO NOTHING;

  SELECT * INTO v_res FROM skilltest_results
  WHERE applicant_id = p_applicant AND test_type_id = p_test_type
  FOR UPDATE;

  SELECT count(*)::int INTO v_assigned
  FROM skilltest_assignments a
  JOIN examiners e ON e.id = a.examiner_id AND e.deleted_at IS NULL
  WHERE a.applicant_id = p_applicant AND a.test_type_id = p_test_type;

  SELECT count(*) FILTER (WHERE s.is_finalized)::int,
         count(*) FILTER (WHERE NOT s.is_finalized
                          AND EXISTS (SELECT 1 FROM skilltest_score_items i WHERE i.score_id = s.id))::int
  INTO v_finalized, v_draft
  FROM skilltest_scores s
  WHERE s.applicant_id = p_applicant AND s.test_type_id = p_test_type;

  SELECT COALESCE(sum(s.total_score), 0) INTO v_total
  FROM skilltest_scores s
  WHERE s.applicant_id = p_applicant AND s.test_type_id = p_test_type
    AND s.is_finalized = true AND s.total_score IS NOT NULL;

  v_avg := CASE WHEN v_finalized > 0 THEN round(v_total / v_finalized, 2) ELSE NULL END;
  v_is_final := (v_assigned > 0 AND v_finalized = v_assigned) OR v_res.force_finalized;
  v_standard := COALESCE((SELECT t.passing_standard FROM skilltest_types t WHERE t.id = p_test_type), 75);
  v_outcome := CASE WHEN v_is_final AND v_avg IS NOT NULL
                    THEN CASE WHEN v_avg >= v_standard THEN 'kompeten' ELSE 'belum_kompeten' END
                    ELSE NULL END;

  v_status := CASE
    WHEN v_assigned = 0 AND v_finalized = 0 AND v_draft = 0 THEN 'belum_dinilai'
    WHEN v_finalized = 0 AND v_draft > 0 THEN 'sedang_dinilai'
    WHEN v_finalized = 0 THEN 'belum_dinilai'
    WHEN v_finalized < v_assigned THEN 'sebagian_selesai'
    ELSE 'seluruh_selesai'
  END;

  UPDATE skilltest_results SET
    assigned_count = v_assigned,
    finalized_count = v_finalized,
    draft_count = v_draft,
    total_of_finalized = v_total,
    average_score = v_avg,
    average_is_final = v_is_final,
    status = v_status,
    passing_standard = v_standard,
    final_outcome = v_outcome,
    last_recalc_at = now()
  WHERE id = v_res.id;
END;
$fn$;

-- ============================================================================
-- FUNGSI BACKEND ts_skilltest_* (RBAC di dalam database; audit lengkap)
-- ============================================================================

-- Daftar jenis skill test (Superadmin & Penguji; dipakai form + PDF).
CREATE OR REPLACE FUNCTION ts_skilltest_types_list(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_rows jsonb;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no, x.name), '[]'::jsonb) INTO v_rows FROM (
    SELECT t.id, t.code, t.name, t.description, t.passing_standard, t.order_no, t.is_active,
           (SELECT count(*)::int FROM skilltest_components c WHERE c.test_type_id = t.id AND c.is_active) AS component_count
    FROM skilltest_types t ORDER BY t.order_no NULLS LAST, t.name) x;
  RETURN jsonb_build_object('data', v_rows);
END;
$fn$;

-- Simpan jenis skill test (buat/ubah) - Superadmin.
CREATE OR REPLACE FUNCTION ts_skilltest_type_save(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_id uuid; v_name text; v_code text; v_desc text;
  v_pass numeric; v_order int; v_active boolean; v_old jsonb; v_row skilltest_types%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_id := NULLIF(p_body ->> 'id', '');
  v_code := NULLIF(btrim(COALESCE(p_body ->> 'code', '')), '');
  v_name := NULLIF(btrim(COALESCE(p_body ->> 'name', '')), '');
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Nama jenis skill test wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  v_pass := COALESCE((p_body ->> 'passing_standard')::numeric, 75);
  IF v_pass < 0 OR v_pass > 100 THEN
    RAISE EXCEPTION 'Standar kelulusan harus antara 0 - 100.' USING ERRCODE = 'TS400';
  END IF;
  v_desc := CASE WHEN p_body ->> 'description' IS NULL THEN NULL ELSE left(p_body ->> 'description', 500) END;
  v_order := COALESCE((p_body ->> 'order_no')::int, 1);
  v_active := COALESCE((p_body ->> 'is_active')::boolean, true);

  IF v_id IS NULL THEN
    IF v_code IS NULL THEN
      RAISE EXCEPTION 'Kode jenis skill test wajib diisi.' USING ERRCODE = 'TS400';
    END IF;
    IF EXISTS (SELECT 1 FROM skilltest_types WHERE lower(code) = lower(v_code)) THEN
      RAISE EXCEPTION 'Kode jenis skill test "%" sudah digunakan.', v_code USING ERRCODE = 'TS409';
    END IF;
    INSERT INTO skilltest_types (code, name, description, passing_standard, order_no, is_active)
    VALUES (v_code, v_name, v_desc, v_pass, v_order, v_active)
    RETURNING * INTO v_row;
  ELSE
    SELECT to_jsonb(t) INTO v_old FROM skilltest_types t WHERE t.id = v_id;
    IF v_old IS NULL THEN
      RAISE EXCEPTION 'Jenis skill test tidak ditemukan.' USING ERRCODE = 'TS404';
    END IF;
    UPDATE skilltest_types SET
      name = v_name,
      description = v_desc,
      passing_standard = v_pass,
      order_no = v_order,
      is_active = v_active
    WHERE id = v_id
    RETURNING * INTO v_row;
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', CASE WHEN v_id IS NULL THEN 'SKILLTEST_TYPE_CREATED' ELSE 'SKILLTEST_TYPE_UPDATED' END,
    'skilltest_type', v_row.id::text,
    'Jenis skill test "' || v_row.name || '" ' || CASE WHEN v_id IS NULL THEN 'dibuat' ELSE 'diperbarui' END || '.',
    v_old, jsonb_build_object('code', v_row.code, 'name', v_row.name, 'passing_standard', v_row.passing_standard,
                              'order_no', v_row.order_no, 'is_active', v_row.is_active),
    p_ip, p_ua);
  RETURN jsonb_build_object('type', to_jsonb(v_row));
END;
$fn$;

-- Daftar komponen penilaian per jenis test (Superadmin & Penguji).
CREATE OR REPLACE FUNCTION ts_skilltest_components_list(p_token uuid, p_test_type_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_rows jsonb; v_weight_total numeric;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  IF p_test_type_id IS NULL THEN
    RAISE EXCEPTION 'ID jenis skill test wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no, x.name), '[]'::jsonb) INTO v_rows FROM (
    SELECT c.id, c.test_type_id, c.name, c.indicator, c.max_score, c.weight, c.order_no, c.is_active
    FROM skilltest_components c
    WHERE c.test_type_id = p_test_type_id
    ORDER BY c.order_no NULLS LAST, c.name) x;
  SELECT COALESCE(sum(weight), 0) INTO v_weight_total FROM skilltest_components
  WHERE test_type_id = p_test_type_id AND is_active;
  RETURN jsonb_build_object('data', v_rows, 'weight_total', round(v_weight_total, 2));
END;
$fn$;

-- Simpan komponen penilaian (buat/ubah) - Superadmin.
CREATE OR REPLACE FUNCTION ts_skilltest_component_save(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_id uuid; v_type uuid; v_name text; v_ind text;
  v_max numeric; v_weight numeric; v_order int; v_active boolean;
  v_old jsonb; v_row skilltest_components%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_id := NULLIF(p_body ->> 'id', '');
  v_type := NULLIF(p_body ->> 'test_type_id', '')::uuid;
  v_name := NULLIF(btrim(COALESCE(p_body ->> 'name', '')), '');
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Nama komponen penilaian wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  v_max := (p_body ->> 'max_score')::numeric;
  v_weight := (p_body ->> 'weight')::numeric;
  IF v_max IS NULL OR v_max <= 0 THEN
    RAISE EXCEPTION 'Nilai maksimal komponen wajib diisi (lebih dari 0).' USING ERRCODE = 'TS400';
  END IF;
  IF v_weight IS NULL OR v_weight <= 0 OR v_weight > 100 THEN
    RAISE EXCEPTION 'Bobot komponen harus antara 0 (tidak termasuk) - 100.' USING ERRCODE = 'TS400';
  END IF;
  v_ind := CASE WHEN p_body ->> 'indicator' IS NULL THEN NULL ELSE left(p_body ->> 'indicator', 1000) END;
  v_order := COALESCE((p_body ->> 'order_no')::int, 1);
  v_active := COALESCE((p_body ->> 'is_active')::boolean, true);

  IF v_id IS NULL THEN
    IF v_type IS NULL THEN
      RAISE EXCEPTION 'ID jenis skill test wajib diisi.' USING ERRCODE = 'TS400';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM skilltest_types WHERE id = v_type) THEN
      RAISE EXCEPTION 'Jenis skill test tidak ditemukan.' USING ERRCODE = 'TS404';
    END IF;
    IF EXISTS (SELECT 1 FROM skilltest_components WHERE test_type_id = v_type AND lower(name) = lower(v_name)) THEN
      RAISE EXCEPTION 'Komponen "%" sudah ada pada jenis test ini.', v_name USING ERRCODE = 'TS409';
    END IF;
    INSERT INTO skilltest_components (test_type_id, name, indicator, max_score, weight, order_no, is_active)
    VALUES (v_type, v_name, v_ind, v_max, v_weight, v_order, v_active)
    RETURNING * INTO v_row;
  ELSE
    SELECT to_jsonb(c) INTO v_old FROM skilltest_components c WHERE c.id = v_id;
    IF v_old IS NULL THEN
      RAISE EXCEPTION 'Komponen penilaian tidak ditemukan.' USING ERRCODE = 'TS404';
    END IF;
    UPDATE skilltest_components SET
      name = v_name, indicator = v_ind, max_score = v_max, weight = v_weight,
      order_no = v_order, is_active = v_active
    WHERE id = v_id
    RETURNING * INTO v_row;
  END IF;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', CASE WHEN v_id IS NULL THEN 'SKILLTEST_COMPONENT_CREATED' ELSE 'SKILLTEST_COMPONENT_UPDATED' END,
    'skilltest_component', v_row.id::text,
    'Komponen penilaian "' || v_row.name || '" pada jenis skill test disimpan.',
    v_old, jsonb_build_object('name', v_row.name, 'max_score', v_row.max_score, 'weight', v_row.weight,
                              'order_no', v_row.order_no, 'is_active', v_row.is_active),
    p_ip, p_ua);
  RETURN jsonb_build_object('component', to_jsonb(v_row));
END;
$fn$;

-- Hapus komponen (ditolak bila sudah dipakai - guard trigger) - Superadmin.
CREATE OR REPLACE FUNCTION ts_skilltest_component_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_row skilltest_components%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_row FROM skilltest_components WHERE id = p_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Komponen penilaian tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  DELETE FROM skilltest_components WHERE id = v_row.id;  -- guard trigger menolak bila terpakai
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILLTEST_COMPONENT_DELETED', 'skilltest_component', v_row.id::text,
    'Komponen penilaian "' || v_row.name || '" dihapus.', to_jsonb(v_row), NULL, p_ip, p_ua);
  RETURN jsonb_build_object('deleted', true);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- REKAPITULASI & ANTRIAN
-- ---------------------------------------------------------------------------

-- Rekap skill test per (pelamar, jenis test) dengan nilai tiap penguji.
-- Superadmin: seluruh data. Penguji: hanya pelamar yang ditugaskan kepadanya.
CREATE OR REPLACE FUNCTION ts_skilltest_rekap(p_token uuid, p_q text, p_test_type_id uuid,
  p_status text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_page int; v_per int; v_total int; v_rows jsonb;
  v_q text; v_status text; v_examiner uuid; v_only_mine boolean;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  v_only_mine := (v_ctx.role = 'penguji');
  IF v_only_mine THEN
    SELECT e.id INTO v_examiner FROM examiners e
    WHERE e.user_id = v_ctx.user_id AND e.deleted_at IS NULL;
    IF v_examiner IS NULL THEN
      RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
    END IF;
  END IF;
  v_q := NULLIF(lower(btrim(COALESCE(p_q, ''))), '');
  v_status := NULLIF(btrim(COALESCE(p_status, '')), '');
  v_page := GREATEST(1, COALESCE(p_page, 1));
  v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));

  SELECT count(*)::int INTO v_total
  FROM skilltest_results r
  JOIN applicant_profiles ap ON ap.id = r.applicant_id
  JOIN skilltest_types t ON t.id = r.test_type_id
  WHERE (p_test_type_id IS NULL OR r.test_type_id = p_test_type_id)
    AND (v_status IS NULL OR r.status = v_status)
    AND (NOT v_only_mine OR EXISTS (
          SELECT 1 FROM skilltest_assignments a2
          WHERE a2.applicant_id = r.applicant_id AND a2.test_type_id = r.test_type_id
            AND a2.examiner_id = v_examiner))
    AND (v_q IS NULL OR lower(ap.full_name) LIKE '%' || v_q || '%'
         OR lower(COALESCE(ap.registration_number, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(ap.formation_name, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(ap.formation_code, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(ap.placement_unit, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(t.name, '')) LIKE '%' || v_q || '%');

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.applicant_name, x.type_name), '[]'::jsonb) INTO v_rows FROM (
    SELECT
      r.id AS result_id, r.applicant_id, r.test_type_id,
      ap.full_name AS applicant_name, ap.registration_number, ap.photo_path,
      ap.formation_code, ap.formation_name, ap.placement_unit, ap.profession,
      t.name AS type_name, t.code AS type_code, t.passing_standard,
      r.assigned_count, r.finalized_count, r.draft_count,
      r.total_of_finalized, r.average_score, r.average_is_final, r.status,
      r.final_outcome, r.force_finalized, r.last_recalc_at,
      (SELECT jsonb_agg(to_jsonb(e2) ORDER BY e2.examiner_no)
       FROM (SELECT a.id AS assignment_id, a.examiner_id, eu.full_name AS examiner_name,
                    e2x.employee_no AS examiner_no_raw,
                    row_number() OVER (PARTITION BY a.applicant_id, a.test_type_id
                                       ORDER BY a.created_at, eu.full_name) AS examiner_no,
                    s.id AS score_id, s.status AS score_status, s.total_score, s.is_finalized,
                    s.finalized_at, s.correction_authorized, s.correction_count,
                    (SELECT count(*)::int FROM skilltest_score_items i WHERE i.score_id = s.id) AS item_count
             FROM skilltest_assignments a
             JOIN examiners e2x ON e2x.id = a.examiner_id
             JOIN users eu ON eu.id = e2x.user_id
             LEFT JOIN skilltest_scores s ON s.assignment_id = a.id
             WHERE a.applicant_id = r.applicant_id AND a.test_type_id = r.test_type_id) e2) AS examiners,
      (SELECT to_jsonb(sc) FROM skilltest_schedules sc
       WHERE sc.applicant_id = r.applicant_id AND sc.test_type_id = r.test_type_id) AS schedule
    FROM skilltest_results r
    JOIN applicant_profiles ap ON ap.id = r.applicant_id
    JOIN skilltest_types t ON t.id = r.test_type_id
    WHERE (p_test_type_id IS NULL OR r.test_type_id = p_test_type_id)
      AND (v_status IS NULL OR r.status = v_status)
      AND (NOT v_only_mine OR EXISTS (
            SELECT 1 FROM skilltest_assignments a3
            WHERE a3.applicant_id = r.applicant_id AND a3.test_type_id = r.test_type_id
              AND a3.examiner_id = v_examiner))
      AND (v_q IS NULL OR lower(ap.full_name) LIKE '%' || v_q || '%'
           OR lower(COALESCE(ap.registration_number, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(ap.formation_name, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(ap.formation_code, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(ap.placement_unit, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(t.name, '')) LIKE '%' || v_q || '%')
    ORDER BY ap.full_name, t.name
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total,
                            'only_mine', v_only_mine);
END;
$fn$;

-- Antrian penilaian milik penguji: daftar penugasan + status lembar.
CREATE OR REPLACE FUNCTION ts_skilltest_my_assignments(p_token uuid, p_q text, p_page int, p_per_page int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e uuid; v_page int; v_per int; v_total int; v_rows jsonb; v_q text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT e.id INTO v_e FROM examiners e
  WHERE e.user_id = v_ctx.user_id AND e.deleted_at IS NULL;
  IF v_e IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  v_q := NULLIF(lower(btrim(COALESCE(p_q, ''))), '');
  v_page := GREATEST(1, COALESCE(p_page, 1));
  v_per := LEAST(50, GREATEST(5, COALESCE(p_per_page, 10)));

  SELECT count(*)::int INTO v_total
  FROM skilltest_assignments a
  JOIN applicant_profiles ap ON ap.id = a.applicant_id
  JOIN skilltest_types t ON t.id = a.test_type_id
  WHERE a.examiner_id = v_e
    AND (v_q IS NULL OR lower(ap.full_name) LIKE '%' || v_q || '%'
         OR lower(COALESCE(ap.registration_number, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(ap.formation_name, '')) LIKE '%' || v_q || '%'
         OR lower(COALESCE(t.name, '')) LIKE '%' || v_q || '%');

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.applicant_name, x.type_name), '[]'::jsonb) INTO v_rows FROM (
    SELECT
      a.id AS assignment_id, a.applicant_id, a.test_type_id, a.created_at AS assigned_at,
      ap.full_name AS applicant_name, ap.academic_title, ap.registration_number, ap.photo_path,
      ap.formation_code, ap.formation_name, ap.placement_unit, ap.profession,
      t.name AS type_name, t.code AS type_code, t.passing_standard,
      (SELECT rn FROM (SELECT a3.id, row_number() OVER (PARTITION BY a3.applicant_id, a3.test_type_id
                                                       ORDER BY a3.created_at, eu3.full_name) AS rn
                       FROM skilltest_assignments a3
                       JOIN examiners e3 ON e3.id = a3.examiner_id
                       JOIN users eu3 ON eu3.id = e3.user_id
                       WHERE a3.applicant_id = a.applicant_id AND a3.test_type_id = a.test_type_id) rnq
       WHERE rnq.id = a.id) AS examiner_no,
      s.id AS score_id, s.status AS score_status, s.total_score, s.is_finalized, s.finalized_at,
      s.correction_authorized, s.correction_count, s.last_saved_at,
      (SELECT count(*)::int FROM skilltest_score_items i WHERE i.score_id = s.id) AS item_count,
      (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.examiner_name)
       FROM (SELECT eu2.full_name AS examiner_name, s2.is_finalized, s2.total_score
             FROM skilltest_assignments a4
             JOIN examiners e4 ON e4.id = a4.examiner_id
             JOIN users eu2 ON eu2.id = e4.user_id
             LEFT JOIN skilltest_scores s2 ON s2.assignment_id = a4.id
             WHERE a4.applicant_id = a.applicant_id AND a4.test_type_id = a.test_type_id) o) AS peers,
      r.average_score, r.average_is_final, r.status AS result_status, r.finalized_count, r.assigned_count,
      (SELECT to_jsonb(sc) FROM skilltest_schedules sc
       WHERE sc.applicant_id = a.applicant_id AND sc.test_type_id = a.test_type_id) AS schedule
    FROM skilltest_assignments a
    JOIN applicant_profiles ap ON ap.id = a.applicant_id
    JOIN skilltest_types t ON t.id = a.test_type_id
    LEFT JOIN skilltest_scores s ON s.assignment_id = a.id
    LEFT JOIN skilltest_results r ON r.applicant_id = a.applicant_id AND r.test_type_id = a.test_type_id
    WHERE a.examiner_id = v_e
      AND (v_q IS NULL OR lower(ap.full_name) LIKE '%' || v_q || '%'
           OR lower(COALESCE(ap.registration_number, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(ap.formation_name, '')) LIKE '%' || v_q || '%'
           OR lower(COALESCE(t.name, '')) LIKE '%' || v_q || '%')
    ORDER BY ap.full_name, t.name
    LIMIT v_per OFFSET (v_page - 1) * v_per) x;

  RETURN jsonb_build_object('data', v_rows, 'page', v_page, 'per_page', v_per, 'total', v_total);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- LEMBAR PENILAIAN (buka / simpan / finalisasi)
-- ---------------------------------------------------------------------------

-- Buka lembar penilaian: identitas lengkap + komponen instrumen + nilai tersimpan.
-- Penguji hanya boleh membuka lembar miliknya sendiri; Superadmin dapat melihat
-- semua (read-only, tanpa tombol simpan pada UI).
CREATE OR REPLACE FUNCTION ts_skilltest_sheet_get(p_token uuid, p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e uuid; v_is_owner boolean; v_a record; v_ap record;
  v_type record; v_components jsonb; v_items jsonb; v_sheet record;
  v_result record; v_schedule record; v_peer jsonb; v_weight_total numeric; v_photo text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  IF p_assignment_id IS NULL THEN
    RAISE EXCEPTION 'ID penugasan wajib diisi.' USING ERRCODE = 'TS400';
  END IF;

  SELECT * INTO v_a FROM skilltest_assignments WHERE id = p_assignment_id;
  IF v_a.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;

  IF v_ctx.role = 'penguji' THEN
    SELECT e.id INTO v_e FROM examiners e WHERE e.user_id = v_ctx.user_id AND e.deleted_at IS NULL;
    IF v_e IS NULL THEN
      RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
    END IF;
    IF v_a.examiner_id <> v_e THEN
      RAISE EXCEPTION 'Lembar penilaian ini bukan tanggung jawab Anda.' USING ERRCODE = 'TS403';
    END IF;
    v_is_owner := true;
  END IF;

  SELECT ap.*, _ts_photo_url(ap.photo_path) AS photo_url INTO v_ap
  FROM applicant_profiles ap WHERE ap.id = v_a.applicant_id;
  SELECT * INTO v_type FROM skilltest_types WHERE id = v_a.test_type_id;
  SELECT * INTO v_schedule FROM skilltest_schedules
  WHERE applicant_id = v_a.applicant_id AND test_type_id = v_a.test_type_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.order_no, x.name), '[]'::jsonb) INTO v_components FROM (
    SELECT c.id AS component_id, c.name, c.indicator, c.max_score, c.weight, c.order_no
    FROM skilltest_components c
    WHERE c.test_type_id = v_a.test_type_id AND c.is_active
    ORDER BY c.order_no NULLS LAST, c.name) x;
  SELECT COALESCE(sum(weight), 0) INTO v_weight_total FROM skilltest_components
  WHERE test_type_id = v_a.test_type_id AND is_active;

  SELECT * INTO v_sheet FROM skilltest_scores WHERE assignment_id = v_a.id;
  v_items := '[]'::jsonb;
  IF v_sheet.id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.no), '[]'::jsonb) INTO v_items FROM (
      SELECT i.component_id, i.component_name, i.indicator, i.weight, i.max_score, i.score, i.notes,
             row_number() OVER (ORDER BY c.order_no NULLS LAST, c.name) AS no
      FROM skilltest_score_items i
      JOIN skilltest_components c ON c.id = i.component_id
      WHERE i.score_id = v_sheet.id) x;
  END IF;

  SELECT * INTO v_result FROM skilltest_results
  WHERE applicant_id = v_a.applicant_id AND test_type_id = v_a.test_type_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(p2) ORDER BY p2.examiner_no), '[]'::jsonb) INTO v_peer FROM (
    SELECT row_number() OVER (PARTITION BY a2.applicant_id, a2.test_type_id
                              ORDER BY a2.created_at, eu.full_name) AS examiner_no,
           eu.full_name AS examiner_name, e2.employee_no,
           s2.status AS score_status, s2.total_score, s2.is_finalized
    FROM skilltest_assignments a2
    JOIN examiners e2 ON e2.id = a2.examiner_id
    JOIN users eu ON eu.id = e2.user_id
    LEFT JOIN skilltest_scores s2 ON s2.assignment_id = a2.id
    WHERE a2.applicant_id = v_a.applicant_id AND a2.test_type_id = v_a.test_type_id) p2;

  RETURN jsonb_build_object(
    'assignment', jsonb_build_object('id', v_a.id, 'notes', v_a.notes, 'assigned_at', v_a.created_at),
    'is_owner', COALESCE(v_is_owner, false),
    'applicant', to_jsonb(v_ap),
    'test_type', to_jsonb(v_type),
    'schedule', CASE WHEN v_schedule.id IS NULL THEN NULL ELSE to_jsonb(v_schedule) END,
    'components', v_components,
    'weight_total', round(v_weight_total, 2),
    'sheet', CASE WHEN v_sheet.id IS NULL THEN NULL ELSE to_jsonb(v_sheet) END,
    'items', v_items,
    'result', CASE WHEN v_result.id IS NULL THEN NULL ELSE to_jsonb(v_result) END,
    'peers', v_peer);
END;
$fn$;

-- Simpan lembar penilaian penguji (draf atau finalisasi) - ATOMIK.
--   p_finalize = false : simpan draf (nilai boleh parsial, tidak dihitung ke rata-rata)
--   p_finalize = true  : validasi penuh, finalisasi, kalkulasi ulang rekap
-- Keamanan konkurensi:
--   * lembar dikunci SELECT ... FOR UPDATE (penguji lain menilai lembar lain
--     sehingga tidak saling menunggu);
--   * UNIQUE(score_id, component_id) menjamin tidak ada nilai duplikat;
--   * rekap dihitung ulang oleh _ts_skilltest_recalc (row lock per kombinasi).
CREATE OR REPLACE FUNCTION ts_skilltest_sheet_save(p_token uuid, p_assignment_id uuid,
  p_body jsonb, p_finalize boolean, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e uuid; v_a record; v_sheet record; v_new_sheet boolean := false;
  v_comp jsonb; v_row jsonb; v_item jsonb; v_components jsonb; v_comp_ids text[];
  v_score numeric; v_provisional numeric := 0; v_weight_total numeric := 0;
  v_notes text; v_finalize boolean := COALESCE(p_finalize, false);
  v_item_count int; v_applicant_name text; v_type_name text;
  v_result record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['penguji']);
  SELECT e.id INTO v_e FROM examiners e WHERE e.user_id = v_ctx.user_id AND e.deleted_at IS NULL;
  IF v_e IS NULL THEN
    RAISE EXCEPTION 'Profil penguji belum tersedia. Hubungi Superadmin.' USING ERRCODE = 'TS404';
  END IF;
  IF p_assignment_id IS NULL THEN
    RAISE EXCEPTION 'ID penugasan wajib diisi.' USING ERRCODE = 'TS400';
  END IF;

  SELECT * INTO v_a FROM skilltest_assignments WHERE id = p_assignment_id;
  IF v_a.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF v_a.examiner_id <> v_e THEN
    RAISE EXCEPTION 'Lembar penilaian ini bukan milik Anda. Anda tidak dapat menyimpan nilai penguji lain.' USING ERRCODE = 'TS403';
  END IF;

  -- Kunci lembar penilaian (buat bila belum ada) untuk serialisasi konkurensi.
  INSERT INTO skilltest_scores (assignment_id, applicant_id, test_type_id, examiner_id)
  VALUES (v_a.id, v_a.applicant_id, v_a.test_type_id, v_a.examiner_id)
  ON CONFLICT (assignment_id) DO NOTHING;
  SELECT * INTO v_sheet FROM skilltest_scores WHERE assignment_id = v_a.id FOR UPDATE;
  v_new_sheet := (v_sheet.last_saved_at IS NULL AND NOT v_sheet.is_finalized
                  AND NOT EXISTS (SELECT 1 FROM skilltest_score_items WHERE score_id = v_sheet.id));

  IF v_sheet.is_finalized AND NOT v_sheet.correction_authorized THEN
    RAISE EXCEPTION 'Nilai Anda sudah difinalisasi dan terkunci. Koreksi memerlukan otorisasi Superadmin.' USING ERRCODE = 'TS423';
  END IF;

  -- Instrumen: komponen aktif jenis test ini.
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_components FROM (
    SELECT c.id::text AS id, c.name, c.indicator, c.weight, c.max_score
    FROM skilltest_components c
    WHERE c.test_type_id = v_a.test_type_id AND c.is_active
    ORDER BY c.order_no NULLS LAST, c.name) x;
  SELECT COALESCE(sum(weight), 0) INTO v_weight_total FROM skilltest_components
  WHERE test_type_id = v_a.test_type_id AND is_active;

  v_notes := CASE WHEN p_body ->> 'notes' IS NULL THEN NULL ELSE left(p_body ->> 'notes', 2000) END;

  -- Validasi & normalisasi item nilai.
  IF jsonb_typeof(COALESCE(p_body -> 'items', '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Data nilai komponen tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  v_item_count := jsonb_array_length(p_body -> 'items');

  CREATE TEMP TABLE _st_items ON COMMIT DROP AS
    SELECT NULL::uuid AS component_id, NULL::text AS component_name, NULL::text AS indicator,
           NULL::numeric AS weight, NULL::numeric AS max_score, NULL::numeric AS score, NULL::text AS notes
    WHERE false;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_body -> 'items') LOOP
    v_comp := NULL;
    FOR v_row IN SELECT * FROM jsonb_array_elements(v_components) LOOP
      IF v_row ->> 'id' = v_item ->> 'component_id' THEN v_comp := v_row; END IF;
    END LOOP;
    IF v_comp IS NULL THEN
      RAISE EXCEPTION 'Komponen penilaian tidak dikenal atau tidak aktif.' USING ERRCODE = 'TS400';
    END IF;
    v_score := (v_item ->> 'score')::numeric;
    IF v_score IS NULL THEN
      RAISE EXCEPTION 'Nilai komponen "%" wajib diisi.', v_comp ->> 'name' USING ERRCODE = 'TS400';
    END IF;
    IF v_score < 0 OR v_score > (v_comp ->> 'max_score')::numeric THEN
      RAISE EXCEPTION 'Nilai komponen "%" harus antara 0 - %.', v_comp ->> 'name', v_comp ->> 'max_score'
        USING ERRCODE = 'TS400';
    END IF;
    INSERT INTO _st_items (component_id, component_name, indicator, weight, max_score, score, notes)
    VALUES ((v_comp ->> 'id')::uuid, v_comp ->> 'name', v_comp ->> 'indicator',
            (v_comp ->> 'weight')::numeric, (v_comp ->> 'max_score')::numeric, v_score,
            CASE WHEN v_item ->> 'notes' IS NULL THEN NULL ELSE left(v_item ->> 'notes', 500) END);
  END LOOP;

  SELECT count(*) INTO v_item_count FROM _st_items;
  IF v_item_count <> jsonb_array_length(v_components) THEN
    RAISE EXCEPTION 'Semua komponen wajib diberi nilai (% dari % komponen terisi).', v_item_count, jsonb_array_length(v_components)
      USING ERRCODE = 'TS400';
  END IF;
  IF round(v_weight_total) <> 100 THEN
    RAISE EXCEPTION 'Total bobot komponen jenis test ini % (harus tepat 100). Hubungi Superadmin untuk memperbaiki instrumen.', round(v_weight_total, 2)
      USING ERRCODE = 'TS400';
  END IF;

  IF v_finalize THEN
    -- cek duplikat komponen pada payload
    SELECT count(*) INTO v_item_count FROM (SELECT component_id FROM _st_items GROUP BY component_id HAVING count(*) > 1) d;
    IF v_item_count > 0 THEN
      RAISE EXCEPTION 'Terdapat nilai komponen ganda pada data yang dikirim.' USING ERRCODE = 'TS400';
    END IF;
  END IF;

  -- Tulis item (replace atomik dalam transaksi fungsi ini).
  DELETE FROM skilltest_score_items WHERE score_id = v_sheet.id;
  INSERT INTO skilltest_score_items (score_id, component_id, component_name, indicator, weight, max_score, score, notes)
  SELECT v_sheet.id, component_id, component_name, indicator, weight, max_score, score, notes FROM _st_items;

  SELECT sum((score / max_score) * weight) INTO v_provisional FROM _st_items;
  v_provisional := round(v_provisional, 2);

  UPDATE skilltest_scores SET
    status = CASE WHEN v_finalize THEN 'finalized' ELSE 'draft' END,
    total_score = v_provisional,
    notes = v_notes,
    is_finalized = v_finalize,
    finalized_at = CASE WHEN v_finalize THEN now() ELSE NULL END,
    correction_authorized = CASE WHEN v_finalize THEN false ELSE v_sheet.correction_authorized END,
    last_saved_at = now()
  WHERE id = v_sheet.id;

  SELECT ap.full_name INTO v_applicant_name FROM applicant_profiles ap WHERE ap.id = v_a.applicant_id;
  SELECT t.name INTO v_type_name FROM skilltest_types t WHERE t.id = v_a.test_type_id;

  -- Kalkulasi ulang rekap (atomik, row lock).
  PERFORM _ts_skilltest_recalc(v_a.applicant_id, v_a.test_type_id);
  SELECT * INTO v_result FROM skilltest_results
  WHERE applicant_id = v_a.applicant_id AND test_type_id = v_a.test_type_id;

  PERFORM _ts_audit(v_ctx.user_id, 'penguji', CASE WHEN v_finalize THEN 'SKILLTEST_FINALIZED' ELSE 'SKILLTEST_DRAFT_SAVED' END,
    'skilltest_score', v_sheet.id::text,
    CASE WHEN v_finalize
      THEN 'Penilaian skill test "' || v_type_name || '" pelamar "' || v_applicant_name || '" DIFINALISASI (total ' || v_provisional || ').'
      ELSE 'Draf penilaian skill test "' || v_type_name || '" pelamar "' || v_applicant_name || '" disimpan (total sementara ' || v_provisional || ').' END,
    NULL,
    jsonb_build_object('total', v_provisional, 'components', v_item_count, 'finalized', v_finalize),
    p_ip, p_ua);

  RETURN jsonb_build_object(
    'saved', true, 'finalized', v_finalize, 'total_score', v_provisional,
    'finalized_at', CASE WHEN v_finalize THEN to_char(now() AT TIME ZONE 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS') ELSE NULL END,
    'average_score', v_result.average_score,
    'average_is_final', v_result.average_is_final,
    'result_status', v_result.status,
    'finalized_count', v_result.finalized_count,
    'assigned_count', v_result.assigned_count,
    'final_outcome', v_result.final_outcome,
    'was_new', v_new_sheet);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- PENUGASAN, PELAKSANAAN, KOREKSI, FINAL MANUAL (Superadmin)
-- ---------------------------------------------------------------------------

-- Buat penugasan penguji: body {applicant_id, test_type_id, examiner_ids:[..]}.
CREATE OR REPLACE FUNCTION ts_skilltest_assign_create(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_applicant uuid; v_type uuid; v_ids jsonb; v_row jsonb;
  v_count int := 0; v_applicant_name text; v_type_name text; v_existing int; v_examiner record;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_applicant := NULLIF(p_body ->> 'applicant_id', '')::uuid;
  v_type := NULLIF(p_body ->> 'test_type_id', '')::uuid;
  IF v_applicant IS NULL OR v_type IS NULL THEN
    RAISE EXCEPTION 'Pelamar dan jenis skill test wajib dipilih.' USING ERRCODE = 'TS400';
  END IF;
  SELECT full_name INTO v_applicant_name FROM applicant_profiles WHERE id = v_applicant;
  IF v_applicant_name IS NULL THEN
    RAISE EXCEPTION 'Pelamar tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT name INTO v_type_name FROM skilltest_types WHERE id = v_type;
  IF v_type_name IS NULL THEN
    RAISE EXCEPTION 'Jenis skill test tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF jsonb_typeof(COALESCE(p_body -> 'examiner_ids', '[]'::jsonb)) <> 'array'
     OR jsonb_array_length(p_body -> 'examiner_ids') = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu penguji.' USING ERRCODE = 'TS400';
  END IF;

  SELECT count(*) INTO v_existing FROM skilltest_assignments
  WHERE applicant_id = v_applicant AND test_type_id = v_type;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_body -> 'examiner_ids') LOOP
    BEGIN
      INSERT INTO skilltest_assignments (applicant_id, test_type_id, examiner_id, assigned_by)
      VALUES (v_applicant, v_type, (v_row #>> '{}')::uuid, v_ctx.user_id)
      RETURNING to_jsonb(skilltest_assignments.*) INTO v_row;
      v_count := v_count + 1;
      SELECT e.id, u.full_name INTO v_examiner FROM examiners e JOIN users u ON u.id = e.user_id
      WHERE e.id = (v_row ->> 'examiner_id')::uuid;
      -- Buat lembar penilaian kosong agar tersedia segera.
      INSERT INTO skilltest_scores (assignment_id, applicant_id, test_type_id, examiner_id)
      VALUES ((v_row ->> 'id')::uuid, v_applicant, v_type, (v_row ->> 'examiner_id')::uuid)
      ON CONFLICT (assignment_id) DO NOTHING;
      PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILLTEST_ASSIGNED', 'skilltest_assignment', v_row ->> 'id',
        'Pelamar "' || v_applicant_name || '" ditugaskan ke penguji "' || v_examiner.full_name ||
        '" untuk skill test "' || v_type_name || '".',
        NULL, jsonb_build_object('applicant_id', v_applicant, 'test_type_id', v_type,
                                 'examiner_id', v_row ->> 'examiner_id'),
        p_ip, p_ua);
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Salah satu penguji sudah ditugaskan untuk pelamar dan jenis test ini.' USING ERRCODE = 'TS409';
    END;
  END LOOP;

  PERFORM _ts_skilltest_recalc(v_applicant, v_type);
  RETURN jsonb_build_object('created', v_count);
END;
$fn$;

-- Hapus penugasan (hanya bila lembar masih kosong) - Superadmin.
CREATE OR REPLACE FUNCTION ts_skilltest_assign_delete(p_token uuid, p_id uuid, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_a record; v_items int; v_examiner_name text; v_applicant_name text; v_type_name text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT a.*, eu.full_name AS examiner_name, ap.full_name AS applicant_name, t.name AS type_name
  INTO v_a
  FROM skilltest_assignments a
  JOIN examiners e ON e.id = a.examiner_id
  JOIN users eu ON eu.id = e.user_id
  JOIN applicant_profiles ap ON ap.id = a.applicant_id
  JOIN skilltest_types t ON t.id = a.test_type_id
  WHERE a.id = p_id;
  IF v_a.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  SELECT count(*) INTO v_items
  FROM skilltest_score_items i
  JOIN skilltest_scores s ON s.id = i.score_id
  WHERE s.assignment_id = v_a.id;
  IF v_items > 0 OR EXISTS (SELECT 1 FROM skilltest_scores WHERE assignment_id = v_a.id AND is_finalized) THEN
    RAISE EXCEPTION 'Penugasan tidak dapat dihapus karena sudah ada nilai yang tersimpan.' USING ERRCODE = 'TS409';
  END IF;
  DELETE FROM skilltest_scores WHERE assignment_id = v_a.id;
  DELETE FROM skilltest_assignments WHERE id = v_a.id;
  PERFORM _ts_skilltest_recalc(v_a.applicant_id, v_a.test_type_id);
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILLTEST_ASSIGN_DELETED', 'skilltest_assignment', v_a.id::text,
    'Penugasan penguji "' || v_a.examiner_name || '" untuk pelamar "' || v_a.applicant_name ||
    '" (skill test "' || v_a.type_name || '") dihapus.',
    NULL, NULL, p_ip, p_ua);
  RETURN jsonb_build_object('deleted', true);
END;
$fn$;

-- Simpan pelaksanaan resmi (tanggal, jam, lokasi, ruangan) - Superadmin.
-- Waktu disimpan apa adanya (WALL CLOCK WITA, zona waktu Asia/Makassar).
CREATE OR REPLACE FUNCTION ts_skilltest_schedule_save(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_applicant uuid; v_type uuid; v_date date;
  v_start time; v_end time; v_location text; v_room text; v_notes text;
  v_row skilltest_schedules%ROWTYPE; v_old jsonb;
  v_applicant_name text; v_type_name text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_applicant := NULLIF(p_body ->> 'applicant_id', '')::uuid;
  v_type := NULLIF(p_body ->> 'test_type_id', '')::uuid;
  IF v_applicant IS NULL OR v_type IS NULL THEN
    RAISE EXCEPTION 'Pelamar dan jenis skill test wajib dipilih.' USING ERRCODE = 'TS400';
  END IF;
  v_date := (p_body ->> 'scheduled_date')::date;
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'Tanggal pelaksanaan wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  IF v_date < DATE '2000-01-01' OR v_date > DATE '2100-12-31' THEN
    RAISE EXCEPTION 'Tanggal pelaksanaan tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  v_start := (p_body ->> 'start_time')::time;
  v_end := (p_body ->> 'end_time')::time;
  IF v_start IS NOT NULL AND v_end IS NOT NULL AND v_end <= v_start THEN
    RAISE EXCEPTION 'Jam selesai harus setelah jam mulai.' USING ERRCODE = 'TS400';
  END IF;
  v_location := NULLIF(btrim(COALESCE(p_body ->> 'location', '')), '');
  v_room := NULLIF(btrim(COALESCE(p_body ->> 'room', '')), '');
  v_notes := CASE WHEN p_body ->> 'notes' IS NULL THEN NULL ELSE left(p_body ->> 'notes', 500) END;

  SELECT full_name INTO v_applicant_name FROM applicant_profiles WHERE id = v_applicant;
  SELECT name INTO v_type_name FROM skilltest_types WHERE id = v_type;

  SELECT to_jsonb(sc) INTO v_old FROM skilltest_schedules sc
  WHERE sc.applicant_id = v_applicant AND sc.test_type_id = v_type;

  INSERT INTO skilltest_schedules (applicant_id, test_type_id, scheduled_date, start_time, end_time,
                                   location, room, notes, created_by)
  VALUES (v_applicant, v_type, v_date, v_start, v_end, v_location, v_room, v_notes, v_ctx.user_id)
  ON CONFLICT (applicant_id, test_type_id) DO UPDATE SET
    scheduled_date = EXCLUDED.scheduled_date,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    location = EXCLUDED.location,
    room = EXCLUDED.room,
    notes = EXCLUDED.notes,
    created_by = EXCLUDED.created_by
  RETURNING * INTO v_row;

  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', CASE WHEN v_old IS NULL THEN 'SKILLTEST_SCHEDULE_CREATED' ELSE 'SKILLTEST_SCHEDULE_UPDATED' END,
    'skilltest_schedule', v_row.id::text,
    'Pelaksanaan skill test "' || v_type_name || '" pelamar "' || v_applicant_name || '" diatur: ' ||
    to_char(v_date, 'YYYY-MM-DD') || ' ' || COALESCE(to_char(v_start, 'HH24:MI'), '') || '-' ||
    COALESCE(to_char(v_end, 'HH24:MI'), '') || ' ' || COALESCE(v_location, '-') || COALESCE('/' || v_room, '') || ' (WITA).',
    v_old, jsonb_build_object('scheduled_date', v_row.scheduled_date, 'start_time', v_row.start_time,
                              'end_time', v_row.end_time, 'location', v_row.location, 'room', v_row.room),
    p_ip, p_ua);
  RETURN jsonb_build_object('schedule', to_jsonb(v_row));
END;
$fn$;

-- Otorisasi koreksi lembar yang sudah final - Superadmin (dengan alasan).
CREATE OR REPLACE FUNCTION ts_skilltest_correction_authorize(p_token uuid, p_score_id uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_ctx record; v_s record; v_reason text; v_examiner_name text; v_applicant_name text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  SELECT * INTO v_s FROM skilltest_scores WHERE id = p_score_id;
  IF v_s.id IS NULL THEN
    RAISE EXCEPTION 'Lembar penilaian tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF NOT v_s.is_finalized THEN
    RAISE EXCEPTION 'Lembar penilaian belum difinalisasi - tidak memerlukan otorisasi koreksi.' USING ERRCODE = 'TS400';
  END IF;
  v_reason := NULLIF(btrim(COALESCE(p_body ->> 'reason', '')), '');
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi (kewenangan resmi Superadmin).' USING ERRCODE = 'TS400';
  END IF;
  UPDATE skilltest_scores SET correction_authorized = true, correction_reason = v_reason WHERE id = v_s.id;
  SELECT eu.full_name INTO v_examiner_name FROM skilltest_scores s
  JOIN examiners e ON e.id = s.examiner_id JOIN users eu ON eu.id = e.user_id WHERE s.id = v_s.id;
  SELECT ap.full_name INTO v_applicant_name FROM applicant_profiles ap WHERE ap.id = v_s.applicant_id;
  PERFORM _ts_skilltest_recalc(v_s.applicant_id, v_s.test_type_id);
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', 'SKILLTEST_CORRECTION_AUTHORIZED', 'skilltest_score', v_s.id::text,
    'Koreksi penilaian pelamar "' || v_applicant_name || '" oleh penguji "' || v_examiner_name ||
    '" diotorisasi. Alasan: ' || v_reason,
    NULL, jsonb_build_object('reason', v_reason), p_ip, p_ua);
  RETURN jsonb_build_object('authorized', true);
END;
$fn$;

-- Tetapkan/batalkan FINAL MANUAL rekap (ketentuan penyelesaian Superadmin).
CREATE OR REPLACE FUNCTION ts_skilltest_force_final(p_token uuid, p_body jsonb, p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_applicant uuid; v_type uuid; v_set boolean; v_reason text;
  v_r record; v_applicant_name text; v_type_name text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);
  v_applicant := NULLIF(p_body ->> 'applicant_id', '')::uuid;
  v_type := NULLIF(p_body ->> 'test_type_id', '')::uuid;
  IF v_applicant IS NULL OR v_type IS NULL THEN
    RAISE EXCEPTION 'Pelamar dan jenis skill test wajib dipilih.' USING ERRCODE = 'TS400';
  END IF;
  v_set := COALESCE((p_body ->> 'is_final')::boolean, true);
  v_reason := NULLIF(btrim(COALESCE(p_body ->> 'reason', '')), '');
  IF v_set AND v_reason IS NULL THEN
    RAISE EXCEPTION 'Alasan penetapan final manual wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  INSERT INTO skilltest_results (applicant_id, test_type_id) VALUES (v_applicant, v_type)
  ON CONFLICT (applicant_id, test_type_id) DO NOTHING;
  UPDATE skilltest_results SET
    force_finalized = v_set,
    forced_by = CASE WHEN v_set THEN v_ctx.user_id ELSE NULL END,
    forced_at = CASE WHEN v_set THEN now() ELSE NULL END,
    forced_reason = CASE WHEN v_set THEN v_reason ELSE NULL END
  WHERE applicant_id = v_applicant AND test_type_id = v_type;
  PERFORM _ts_skilltest_recalc(v_applicant, v_type);
  SELECT * INTO v_r FROM skilltest_results WHERE applicant_id = v_applicant AND test_type_id = v_type;
  SELECT full_name INTO v_applicant_name FROM applicant_profiles WHERE id = v_applicant;
  SELECT name INTO v_type_name FROM skilltest_types WHERE id = v_type;
  PERFORM _ts_audit(v_ctx.user_id, 'superadmin', CASE WHEN v_set THEN 'SKILLTEST_FORCED_FINAL' ELSE 'SKILLTEST_FORCED_FINAL_REVOKED' END,
    'skilltest_result', v_r.id::text,
    CASE WHEN v_set
      THEN 'Rekap skill test "' || v_type_name || '" pelamar "' || v_applicant_name || '" ditetapkan FINAL manual. Alasan: ' || v_reason
      ELSE 'Penetapan FINAL manual untuk pelamar "' || v_applicant_name || '" (skill test "' || v_type_name || '") dibatalkan.' END,
    NULL, jsonb_build_object('is_final', v_set, 'reason', v_reason), p_ip, p_ua);
  RETURN jsonb_build_object('result', to_jsonb(v_r));
END;
$fn$;

-- ---------------------------------------------------------------------------
-- DATA LAPORAN PDF INDIVIDUAL (satu penguji x satu pelamar = satu PDF)
-- ---------------------------------------------------------------------------

-- Data lengkap untuk berita acara PDF: identitas pelamar (A), pelaksanaan (B),
-- penguji (C), rincian nilai (D), kesimpulan (E), tanda tangan (F).
-- Penguji hanya dapat mengakses data lembar miliknya sendiri; Superadmin semua.
CREATE OR REPLACE FUNCTION ts_skilltest_pdf_data(p_token uuid, p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record; v_e uuid; v_a record; v_ap record; v_type record; v_sched record;
  v_sheet record; v_items jsonb; v_result record; v_examiner record;
  v_examiner_no int; v_avg numeric; v_is_final boolean; v_finalized_count int; v_assigned_count int;
  v_agency text;
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin', 'penguji']);
  IF p_assignment_id IS NULL THEN
    RAISE EXCEPTION 'ID penugasan wajib diisi.' USING ERRCODE = 'TS400';
  END IF;
  SELECT * INTO v_a FROM skilltest_assignments WHERE id = p_assignment_id;
  IF v_a.id IS NULL THEN
    RAISE EXCEPTION 'Penugasan tidak ditemukan.' USING ERRCODE = 'TS404';
  END IF;
  IF v_ctx.role = 'penguji' THEN
    SELECT e.id INTO v_e FROM examiners e WHERE e.user_id = v_ctx.user_id AND e.deleted_at IS NULL;
    IF v_e IS NULL OR v_a.examiner_id <> v_e THEN
      RAISE EXCEPTION 'Anda tidak memiliki hak atas laporan penilaian ini.' USING ERRCODE = 'TS403';
    END IF;
  END IF;

  SELECT ap.*, _ts_photo_url(ap.photo_path) AS photo_url INTO v_ap
  FROM applicant_profiles ap WHERE ap.id = v_a.applicant_id;
  SELECT * INTO v_type FROM skilltest_types WHERE id = v_a.test_type_id;
  SELECT * INTO v_sched FROM skilltest_schedules
  WHERE applicant_id = v_a.applicant_id AND test_type_id = v_a.test_type_id;
  SELECT * INTO v_sheet FROM skilltest_scores WHERE assignment_id = v_a.id;
  SELECT * INTO v_examiner FROM examiners e JOIN users u ON u.id = e.user_id WHERE e.id = v_a.examiner_id;

  SELECT rn INTO v_examiner_no FROM (
    SELECT a2.id AS aid, row_number() OVER (PARTITION BY a2.applicant_id, a2.test_type_id
                                            ORDER BY a2.created_at, u.full_name) AS rn
    FROM skilltest_assignments a2
    JOIN examiners e2 ON e2.id = a2.examiner_id
    JOIN users u ON u.id = e2.user_id
    WHERE a2.applicant_id = v_a.applicant_id AND a2.test_type_id = v_a.test_type_id
  ) x WHERE x.aid = v_a.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.no), '[]'::jsonb) INTO v_items FROM (
    SELECT i.component_name, i.indicator, i.weight, i.max_score, i.score, i.notes,
           row_number() OVER (ORDER BY c.order_no NULLS LAST, c.name) AS no
    FROM skilltest_score_items i
    JOIN skilltest_components c ON c.id = i.component_id
    WHERE i.score_id = v_sheet.id) x;

  SELECT * INTO v_result FROM skilltest_results
  WHERE applicant_id = v_a.applicant_id AND test_type_id = v_a.test_type_id;
  v_avg := CASE WHEN v_result.id IS NOT NULL THEN v_result.average_score ELSE NULL END;
  v_is_final := CASE WHEN v_result.id IS NOT NULL THEN v_result.average_is_final ELSE false END;
  v_finalized_count := COALESCE(v_result.finalized_count, 0);
  v_assigned_count := COALESCE(v_result.assigned_count, 0);

  SELECT COALESCE(s.value ->> 'agency_name', 'DINAS KESEHATAN KABUPATEN KUTAI KARTANEGARA') INTO v_agency
  FROM system_settings s WHERE s.key = 'agency_profile';

  RETURN jsonb_build_object(
    'applicant', to_jsonb(v_ap),
    'test_type', to_jsonb(v_type),
    'schedule', CASE WHEN v_sched.id IS NULL THEN NULL ELSE to_jsonb(v_sched) END,
    'examiner', jsonb_build_object(
      'name', v_examiner.full_name,
      'employee_no', v_examiner.employee_no,
      'specialization', v_examiner.specialization,
      'username', v_examiner.username,
      'examiner_no', v_examiner_no),
    'sheet', CASE WHEN v_sheet.id IS NULL THEN NULL ELSE to_jsonb(v_sheet) END,
    'items', v_items,
    'result', jsonb_build_object(
      'average_score', v_avg, 'average_is_final', v_is_final,
      'finalized_count', v_finalized_count, 'assigned_count', v_assigned_count,
      'final_outcome', COALESCE(v_result.final_outcome, NULL),
      'passing_standard', COALESCE(v_result.passing_standard, v_type.passing_standard),
      'status', COALESCE(v_result.status, 'belum_dinilai'),
      'total_of_finalized', COALESCE(v_result.total_of_finalized, 0)),
    'agency', v_agency,
    'generated_at', to_char(now() AT TIME ZONE 'Asia/Makassar', 'YYYY-MM-DD HH24:MI') || ' WITA');
END;
$fn$;

-- ---------------------------------------------------------------------------
-- Rangkum katalog jenis test default (idempoten per kode - tidak menimpa
-- data produksi; katalog dapat diubah Superadmin).
-- ---------------------------------------------------------------------------
INSERT INTO skilltest_types (code, name, description, passing_standard, order_no)
SELECT 'PRAKTIK-KLINIS', 'Praktik Klinis',
       'Uji praktik keterampilan klinis sesuai kompetensi profesi.', 75, 1
WHERE NOT EXISTS (SELECT 1 FROM skilltest_types WHERE lower(code) = lower('PRAKTIK-KLINIS'));
INSERT INTO skilltest_types (code, name, description, passing_standard, order_no)
SELECT 'OSCE', 'OSCE (Objective Structured Clinical Examination)',
       'Ujian klinis terstruktur objektif lintas stasiun.', 75, 2
WHERE NOT EXISTS (SELECT 1 FROM skilltest_types WHERE lower(code) = lower('OSCE'));

-- ---------------------------------------------------------------------------
-- Hak akses ts_app: fungsi baru dapat dieksekusi oleh peran aplikasi.
-- (Fungsi internal _ts_skilltest_recalc tidak diberi GRANT - hanya dipanggil
--  dari dalam fungsi SECURITY DEFINER lain.)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ts_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_types_list(uuid) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_type_save(uuid, jsonb, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_components_list(uuid, uuid) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_component_save(uuid, jsonb, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_component_delete(uuid, uuid, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_rekap(uuid, text, uuid, text, int, int) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_my_assignments(uuid, text, int, int) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_sheet_get(uuid, uuid) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_sheet_save(uuid, uuid, jsonb, boolean, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_assign_create(uuid, jsonb, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_assign_delete(uuid, uuid, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_schedule_save(uuid, jsonb, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_correction_authorize(uuid, uuid, jsonb, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_force_final(uuid, jsonb, text, text) TO ts_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ts_skilltest_pdf_data(uuid, uuid) TO ts_app';
  END IF;
END $$;
