-- ============================================================================
-- TEST-SKILL - Skema Database (PostgreSQL 14+ / Neon PostgreSQL)
-- Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan
-- Dinas Kesehatan Kabupaten Kutai Kartanegara
--
-- Menjalankan:
--   npm run migrate        (via node)  ATAU
--   psql "$DATABASE_URL" -f db/schema.sql
--
-- Berisi 20 tabel, indeks, foreign key, constraint, soft delete, dan
-- trigger updated_at. Tidak ada data contoh/palsu yang disisipkan di sini.
-- ============================================================================

-- 1) roles ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code        varchar(30)  NOT NULL UNIQUE,
  name        varchar(100) NOT NULL,
  description text,
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now()
);

-- 2) users ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id              uuid NOT NULL REFERENCES roles(id),
  username             varchar(60)  NOT NULL,
  password_hash        text         NOT NULL,
  full_name            varchar(150) NOT NULL,
  email                varchar(150),
  must_change_password boolean      NOT NULL DEFAULT true,
  token_version        integer      NOT NULL DEFAULT 1,
  is_active            boolean      NOT NULL DEFAULT true,
  last_login_at        timestamptz,
  deleted_at           timestamptz,
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_active
  ON users (lower(username)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role_id);
CREATE INDEX IF NOT EXISTS ix_users_deleted ON users (deleted_at);

-- 3) participants ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS participants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  employee_no varchar(30),
  status      varchar(20) NOT NULL DEFAULT 'aktif',
  deleted_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- 4) participant_profiles -----------------------------------------------------
CREATE TABLE IF NOT EXISTS participant_profiles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  nik            varchar(16),
  full_name      varchar(150),
  place_of_birth varchar(100),
  date_of_birth  date,
  gender         varchar(1) CHECK (gender IN ('L', 'P')),
  profession     varchar(100),
  position       varchar(100),
  work_unit      varchar(150),
  phone          varchar(20),
  email          varchar(150),
  avatar_path    text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- 5) examiners ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS examiners (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  employee_no    varchar(30),
  specialization varchar(100),
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- 6) skills ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skills (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             varchar(40),
  name             varchar(150) NOT NULL,
  category         varchar(80),
  description      text,
  passing_standard numeric(5,2) NOT NULL DEFAULT 75 CHECK (passing_standard >= 0 AND passing_standard <= 100),
  is_active        boolean      NOT NULL DEFAULT true,
  deleted_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_skills_code ON skills (lower(code)) WHERE code IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_skills_category ON skills (category);

-- 7) competencies --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competencies (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       varchar(40),
  name       varchar(150) NOT NULL,
  description text,
  is_active  boolean      NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_competencies_code ON competencies (lower(code)) WHERE code IS NOT NULL AND deleted_at IS NULL;

-- 8) competency_indicators ------------------------------------------------------
CREATE TABLE IF NOT EXISTS competency_indicators (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competency_id uuid NOT NULL REFERENCES competencies(id) ON DELETE CASCADE,
  name          text        NOT NULL,
  expected      text,
  order_no      integer     NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_indicators_competency ON competency_indicators (competency_id);

-- 9) skill_competencies (komponen penilaian per skill: bobot + nilai maksimal) --
CREATE TABLE IF NOT EXISTS skill_competencies (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  skill_id      uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  competency_id uuid NOT NULL REFERENCES competencies(id),
  weight        numeric(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  max_score     numeric(5,2) NOT NULL CHECK (max_score > 0),
  order_no      integer      NOT NULL DEFAULT 1,
  created_at    timestamptz  NOT NULL DEFAULT now(),
  updated_at    timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT uq_skill_competencies UNIQUE (skill_id, competency_id)
);
CREATE INDEX IF NOT EXISTS ix_sc_skill ON skill_competencies (skill_id);

-- 10) examiner_assignments (Superadmin menugaskan peserta ke penguji) -----------
CREATE TABLE IF NOT EXISTS examiner_assignments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  examiner_id    uuid NOT NULL REFERENCES examiners(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  notes          text,
  assigned_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_examiner_participant UNIQUE (examiner_id, participant_id)
);
CREATE INDEX IF NOT EXISTS ix_ea_participant ON examiner_assignments (participant_id);

-- 11) participant_skills (status skill milik peserta) ----------------------------
CREATE TABLE IF NOT EXISTS participant_skills (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  skill_id       uuid NOT NULL REFERENCES skills(id),
  examiner_id    uuid REFERENCES examiners(id) ON DELETE SET NULL,
  status         varchar(20) NOT NULL DEFAULT 'belum_diuji'
                 CHECK (status IN ('belum_diuji', 'sedang_diuji', 'selesai', 'perlu_uji_ulang')),
  assigned_at    timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_participant_skills UNIQUE (participant_id, skill_id)
);
CREATE INDEX IF NOT EXISTS ix_ps_skill ON participant_skills (skill_id);
CREATE INDEX IF NOT EXISTS ix_ps_examiner ON participant_skills (examiner_id);
CREATE INDEX IF NOT EXISTS ix_ps_status ON participant_skills (status);

-- 12) exam_schedules -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exam_schedules (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_skill_id uuid NOT NULL UNIQUE REFERENCES participant_skills(id) ON DELETE CASCADE,
  examiner_id          uuid REFERENCES examiners(id) ON DELETE SET NULL,
  scheduled_date       date        NOT NULL,
  scheduled_time       time,
  location             varchar(150),
  notes                text,
  status               varchar(20) NOT NULL DEFAULT 'terjadwal'
                       CHECK (status IN ('terjadwal', 'berlangsung', 'selesai', 'dibatalkan')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_esched_date ON exam_schedules (scheduled_date);
CREATE INDEX IF NOT EXISTS ix_esched_examiner ON exam_schedules (examiner_id);

-- 13) exam_sessions ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exam_sessions (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_skill_id uuid NOT NULL REFERENCES participant_skills(id) ON DELETE CASCADE,
  examiner_id          uuid REFERENCES examiners(id) ON DELETE SET NULL,
  started_at           timestamptz NOT NULL DEFAULT now(),
  finished_at          timestamptz,
  status               varchar(20) NOT NULL DEFAULT 'berlangsung'
                       CHECK (status IN ('berlangsung', 'selesai', 'dibatalkan')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_esess_ps ON exam_sessions (participant_skill_id);

-- 14) exam_assessments (lembar penilaian per sesi; draft sebelum finalisasi) -------
CREATE TABLE IF NOT EXISTS exam_assessments (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_session_id       uuid NOT NULL UNIQUE REFERENCES exam_sessions(id) ON DELETE CASCADE,
  examiner_id           uuid REFERENCES examiners(id) ON DELETE SET NULL,
  total_score           numeric(5,2),
  recommendation        varchar(20) CHECK (recommendation IN ('kompeten', 'belum_kompeten', 'perlu_uji_ulang')),
  examiner_notes        text,
  checklist_state       jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_finalized          boolean     NOT NULL DEFAULT false,
  finalized_at          timestamptz,
  correction_authorized boolean     NOT NULL DEFAULT false,
  correction_reason     text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- 15) assessment_details (nilai per komponen kompetensi + snapshot) -----------------
CREATE TABLE IF NOT EXISTS assessment_details (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id       uuid NOT NULL REFERENCES exam_assessments(id) ON DELETE CASCADE,
  skill_competency_id uuid NOT NULL REFERENCES skill_competencies(id),
  competency_name     varchar(150) NOT NULL,
  weight              numeric(5,2) NOT NULL,
  max_score           numeric(5,2) NOT NULL,
  score               numeric(5,2) NOT NULL CHECK (score >= 0),
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_assessment_component UNIQUE (assessment_id, skill_competency_id)
);
CREATE INDEX IF NOT EXISTS ix_ad_assessment ON assessment_details (assessment_id);

-- 16) exam_results (hasil final yang otomatis tersinkron ke akun peserta) -----------
CREATE TABLE IF NOT EXISTS exam_results (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id         uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  skill_id               uuid NOT NULL REFERENCES skills(id),
  assessment_id          uuid REFERENCES exam_assessments(id),
  examiner_id            uuid REFERENCES examiners(id),
  total_score            numeric(5,2),
  passing_standard       numeric(5,2) NOT NULL DEFAULT 75,
  final_status           varchar(20) NOT NULL
                         CHECK (final_status IN ('kompeten', 'belum_kompeten', 'perlu_uji_ulang')),
  examiner_notes         text,
  is_locked              boolean     NOT NULL DEFAULT true,
  correction_authorized  boolean     NOT NULL DEFAULT false,
  correction_count       integer     NOT NULL DEFAULT 0,
  last_correction_at     timestamptz,
  last_correction_reason text,
  finalized_at           timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_exam_results UNIQUE (participant_id, skill_id)
);
CREATE INDEX IF NOT EXISTS ix_er_skill ON exam_results (skill_id);
CREATE INDEX IF NOT EXISTS ix_er_examiner ON exam_results (examiner_id);
CREATE INDEX IF NOT EXISTS ix_er_status ON exam_results (final_status);
CREATE INDEX IF NOT EXISTS ix_er_finalized ON exam_results (finalized_at);

-- 17) audit_logs ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id          bigserial PRIMARY KEY,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  role        varchar(30),
  action      varchar(60) NOT NULL,
  entity_type varchar(40),
  entity_id   varchar(80),
  description text,
  old_values  jsonb,
  new_values  jsonb,
  ip_address  varchar(64),
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_audit_user ON audit_logs (user_id);
CREATE INDEX IF NOT EXISTS ix_audit_action ON audit_logs (action);
CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_entity ON audit_logs (entity_type, entity_id);

-- 18) system_settings -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_settings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key        varchar(60) NOT NULL UNIQUE,
  value      jsonb NOT NULL,
  description text,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Tabel penyimpanan blob avatar. Isi biner BYTEA, dibatasi oleh pengaturan
-- avatar_max_mb. Referensi disimpan sebagai 'db:<uuid>' pada avatar_path.
-- ============================================================================
CREATE TABLE IF NOT EXISTS file_blobs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime_type  varchar(40) NOT NULL,
  content    bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 20) app_sessions - sesi login aplikasi (token di database).
-- Arsitektur "GitHub Pages + Neon sebagai backend" tidak memiliki server
-- Node, sehingga sesi diganti dari cookie HttpOnly menjadi token yang
-- disimpan di tabel ini dan divalidasi di dalam fungsi backend (backend.sql).
-- ============================================================================
CREATE TABLE IF NOT EXISTS app_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token         uuid        NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_version integer     NOT NULL DEFAULT 1,
  ip_address    varchar(64),
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL DEFAULT now() + interval '8 hours'
);
CREATE INDEX IF NOT EXISTS ix_sessions_user ON app_sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_sessions_expires ON app_sessions (expires_at);

-- ============================================================================
-- Trigger updated_at otomatis
-- ============================================================================
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'roles','users','participants','participant_profiles','examiners',
    'skills','competencies','competency_indicators','skill_competencies',
    'examiner_assignments','participant_skills','exam_schedules','exam_sessions',
    'exam_assessments','assessment_details','exam_results','system_settings'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END $$;
