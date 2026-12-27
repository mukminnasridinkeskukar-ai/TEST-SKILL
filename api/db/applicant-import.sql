-- ============================================================================
-- TEST-SKILL - Migrasi Fitur "Impor Massal Profil Pelamar (CSV)"
-- Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan
-- Dinas Kesehatan Kabupaten Kutai Kartanegara
-- ----------------------------------------------------------------------------
-- Menambahkan fungsi backend untuk impor massal data profil pelamar lewat CSV
-- (khusus Superadmin). TIDAK membuat tabel baru; seluruh data tetap tersimpan
-- pada tabel applicant_profiles yang sudah ada (fitur Profil Pelamar).
--
-- Fungsi baru:
--   * _ts_import_norm_date(p_val)          : normalisasi tanggal CSV
--   * _ts_import_body(p_row, known...)     : pemetaan kolom CSV -> kolom DB,
--                                            validasi per baris + peringatan
--   * _ts_import_old_snapshot / _ts_import_new_snapshot :
--                                            cuplikan kanonik untuk pratinjau
--                                            perubahan dan audit
--   * ts_applicant_import_check(...)       : validasi + deteksi duplikat,
--                                            TIDAK menyimpan apa pun
--   * ts_applicant_import_apply(...)       : eksekusi impor (atomic per baris
--                                            dengan laporan transparan), audit
--
-- Desain keamanan (identik dengan backend.sql / applicant-profiles.sql):
--   * SECURITY DEFINER dengan search_path terkunci;
--   * sesi (token) dan peran divalidasi DI DALAM fungsi (_ts_ctx/_ts_check_role);
--   * hanya peran "superadmin" yang diizinkan; Penguji/Peserta ditolak (TS403);
--   * ts_app hanya diberi EXECUTE fungsi ts_* / _ts_* (ts_grant_app_role());
--   * seluruh penambahan/perubahan tercatat di audit_logs.
--
-- IDEMPOTEN: aman dijalankan berulang (CREATE OR REPLACE, IF NOT EXISTS).
-- Tidak mengubah tabel, fungsi, atau data yang sudah berjalan. Tanpa data
-- contoh/palsu.
-- ============================================================================

-- Indeks pendukung pencocokan duplikat berdasarkan nomor registrasi
-- (NIK sudah berindeks melalui ix_applicant_profiles_nik).
CREATE INDEX IF NOT EXISTS ix_applicant_profiles_regno
  ON applicant_profiles (registration_number);

-- ============================================================================
-- HELPER 1: normalisasi tanggal dari CSV
-- Menerima YYYY-MM-DD (disarankan), DD/MM/YYYY, atau DD-MM-YYYY.
-- Mengembalikan {"val": "YYYY-MM-DD" | null, "err": pesan | null}
-- ============================================================================
CREATE OR REPLACE FUNCTION _ts_import_norm_date(p_val text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  s text;
  v date;
BEGIN
  s := btrim(COALESCE(p_val, ''));
  IF s = '' THEN
    RETURN jsonb_build_object('val', NULL, 'err', NULL);
  END IF;
  BEGIN
    IF s ~ '^\d{4}-\d{1,2}-\d{1,2}$' THEN
      v := s::date;
    ELSIF s ~ '^\d{1,2}/\d{1,2}/\d{4}$' THEN
      v := make_date(split_part(s, '/', 3)::int,
                     split_part(s, '/', 2)::int,
                     split_part(s, '/', 1)::int);
    ELSIF s ~ '^\d{1,2}-\d{1,2}-\d{4}$' THEN
      v := make_date(split_part(s, '-', 3)::int,
                     split_part(s, '-', 2)::int,
                     split_part(s, '-', 1)::int);
    ELSE
      RETURN jsonb_build_object('val', NULL, 'err',
        'format tidak dikenal; gunakan YYYY-MM-DD (disarankan) atau DD/MM/YYYY');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('val', NULL, 'err',
      'tanggal tidak valid (periksa hari/bulan)');
  END;
  RETURN jsonb_build_object('val', to_char(v, 'YYYY-MM-DD'), 'err', NULL);
END;
$fn$;

-- ============================================================================
-- HELPER 2: pemetaan + validasi satu baris CSV
-- Input  : p_row         = objek kolom CSV (header template resmi)
--          p_known_codes = daftar kode formasi yang sudah tersedia (bisa kosong)
--          p_known_units = daftar unit penempatan yang sudah tersedia
-- Output : {"body": <json kolom DB ternormalisasi>,
--           "errors": [..], "warnings": [..]}
-- Tidak melakukan akses tabel (murni), sehingga aman dipanggil per baris.
-- ============================================================================
CREATE OR REPLACE FUNCTION _ts_import_body(p_row jsonb, p_known_codes text[], p_known_units text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  c jsonb := COALESCE(p_row, '{}'::jsonb);
  s text;
  d jsonb;
  v jsonb;
  v_title text;
  v_nik text;
  v_phone text;
  v_gender text;
  v_dob text;
  v_str_exp text;
  v_gpa text;
  v_year text;
  v_fcode text;
  v_unit text;
  errs text[] := ARRAY[]::text[];
  warns text[] := ARRAY[]::text[];
  r record;
BEGIN
  /* ----- A. Identitas ---------------------------------------------------- */
  /* Nama lengkap (wajib) */
  IF btrim(COALESCE(c ->> 'nama_lengkap', '')) = '' THEN
    errs := array_append(errs, 'Nama lengkap belum diisi.');
  END IF;

  /* Gelar depan + gelar belakang -> satu kolom academic_title (dipisah spasi) */
  v_title := btrim(btrim(COALESCE(c ->> 'gelar_depan', '')) || ' ' ||
                   btrim(COALESCE(c ->> 'gelar_belakang', '')));

  /* NIK: diperlakukan sebagai TEKS; spasi/strip dibuang; wajib 16 digit bila diisi */
  v_nik := regexp_replace(btrim(COALESCE(c ->> 'nik', '')), '[\s\-]', '', 'g');
  IF v_nik <> '' AND v_nik !~ '^\d{16}$' THEN
    errs := array_append(errs, 'NIK tidak valid (harus tepat 16 digit angka).');
  END IF;

  /* Tanggal lahir */
  d := _ts_import_norm_date(c ->> 'tanggal_lahir');
  IF d ->> 'err' IS NOT NULL THEN
    errs := array_append(errs, 'Tanggal lahir ' || (d ->> 'err') || '.');
  ELSE
    v_dob := d ->> 'val';
  END IF;

  /* Jenis kelamin: L/P atau Laki-laki/Perempuan (bahkan Pria/Wanita) */
  s := lower(btrim(COALESCE(c ->> 'jenis_kelamin', '')));
  IF s = '' THEN
    v_gender := '';
  ELSIF s IN ('l', 'laki-laki', 'laki_laki', 'pria', 'm') THEN
    v_gender := 'L';
  ELSIF s IN ('p', 'perempuan', 'wanita', 'f') THEN
    v_gender := 'P';
  ELSE
    errs := array_append(errs, 'Jenis kelamin harus L (Laki-laki) atau P (Perempuan).');
  END IF;

  /* Nomor HP: teks; spasi/strip/titik/kurung dibuang sebelum divalidasi */
  v_phone := regexp_replace(btrim(COALESCE(c ->> 'nomor_hp', '')), '[\s\-\(\)\.]', '', 'g');
  IF v_phone <> '' AND v_phone !~ '^\+?\d{8,16}$' THEN
    errs := array_append(errs, 'Nomor HP tidak valid (8-16 digit, boleh diawali +).');
  END IF;

  /* Email */
  s := btrim(COALESCE(c ->> 'email', ''));
  IF s <> '' AND s !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    errs := array_append(errs, 'Email tidak valid.');
  END IF;

  /* ----- B. Pendidikan --------------------------------------------------- */
  /* Tahun lulus */
  v_year := regexp_replace(btrim(COALESCE(c ->> 'tahun_lulus', '')), '[\s]', '', 'g');
  IF v_year <> '' THEN
    IF v_year !~ '^\d{4}$' THEN
      errs := array_append(errs, 'Tahun lulus harus 4 digit angka (mis. 2012).');
    ELSIF v_year::int < 1960 OR v_year::int > 2100 THEN
      errs := array_append(errs, 'Tahun lulus harus di antara 1960 dan 2100.');
    END IF;
  END IF;

  /* IPK: koma desimal diterima dan dinormalisasi ke titik */
  v_gpa := btrim(COALESCE(c ->> 'ipk', ''));
  IF v_gpa <> '' THEN
    s := replace(v_gpa, ',', '.');
    BEGIN
      IF s::numeric < 0 OR s::numeric > 4 THEN
        errs := array_append(errs, 'IPK harus di antara 0 dan 4.');
      ELSE
        v_gpa := s;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      errs := array_append(errs, 'IPK harus berupa angka (mis. 3.55).');
    END;
  END IF;

  /* ----- C. Profesi ------------------------------------------------------- */
  d := _ts_import_norm_date(c ->> 'masa_berlaku_str');
  IF d ->> 'err' IS NOT NULL THEN
    errs := array_append(errs, 'Masa berlaku STR ' || (d ->> 'err') || '.');
  ELSE
    v_str_exp := d ->> 'val';
  END IF;

  /* ----- D. Pendaftaran: peringatan formasi/unit -------------------------- */
  v_fcode := btrim(COALESCE(c ->> 'kode_formasi', ''));
  v_unit  := btrim(COALESCE(c ->> 'unit_penempatan', ''));
  IF v_fcode <> '' AND NOT (lower(v_fcode) = ANY (SELECT lower(x) FROM unnest(p_known_codes) x)) THEN
    warns := array_append(warns, 'Kode formasi "' || v_fcode || '" belum ada di data formasi yang tersedia (tetap disimpan).');
  END IF;
  IF v_unit <> '' AND NOT (lower(v_unit) = ANY (SELECT lower(x) FROM unnest(p_known_units) x)) THEN
    warns := array_append(warns, 'Unit penempatan "' || v_unit || '" belum ada di data unit yang tersedia (tetap disimpan).');
  END IF;

  /* ----- Susun kandidat kolom DB (nilai teks mentah hasil trim) ----------- */
  v := jsonb_build_object(
    'full_name',            btrim(COALESCE(c ->> 'nama_lengkap', '')),
    'academic_title',       v_title,
    'nik',                  v_nik,
    'place_of_birth',       btrim(COALESCE(c ->> 'tempat_lahir', '')),
    'date_of_birth',        COALESCE(v_dob, ''),
    'gender',               v_gender,
    'religion',             btrim(COALESCE(c ->> 'agama', '')),
    'marital_status',       btrim(COALESCE(c ->> 'status_perkawinan', '')),
    'address',              btrim(COALESCE(c ->> 'alamat', '')),
    'phone',                v_phone,
    'email',                btrim(COALESCE(c ->> 'email', '')),
    'last_education',       btrim(COALESCE(c ->> 'pendidikan_terakhir', '')),
    'education_institution', btrim(COALESCE(c ->> 'institusi_pendidikan', '')),
    'study_program',        btrim(COALESCE(c ->> 'program_studi', '')),
    'graduation_year',      COALESCE(v_year, ''),
    'gpa',                  COALESCE(v_gpa, ''),
    'health_worker_type',   btrim(COALESCE(c ->> 'jenis_tenaga', '')),
    'profession',           btrim(COALESCE(c ->> 'profesi', '')),
    'position',             btrim(COALESCE(c ->> 'jabatan', '')),
    'str_number',           btrim(COALESCE(c ->> 'nomor_str', '')),
    'str_expiry',           COALESCE(v_str_exp, ''),
    'work_experience',      btrim(COALESCE(c ->> 'pengalaman_kerja', '')),
    'training_history',     btrim(COALESCE(c ->> 'riwayat_pelatihan', '')),
    'competencies',         btrim(COALESCE(c ->> 'kompetensi_keahlian', '')),
    'formation_code',       v_fcode,
    'formation_name',       btrim(COALESCE(c ->> 'nama_formasi', '')),
    'placement_unit',       v_unit,
    'registration_number',  btrim(COALESCE(c ->> 'nomor_registrasi', '')),
    'additional_info',      btrim(COALESCE(c ->> 'informasi_tambahan', ''))
  );

  /* ----- Pemeriksaan panjang maksimum (pakai nama kolom CSV) -------------- */
  FOR r IN
    SELECT * FROM jsonb_each(jsonb_build_object(
      'nama_lengkap',        jsonb_build_array('full_name', 150),
      'nik',                 jsonb_build_array('nik', 16),
      'tempat_lahir',        jsonb_build_array('place_of_birth', 100),
      'agama',               jsonb_build_array('religion', 30),
      'status_perkawinan',   jsonb_build_array('marital_status', 30),
      'nomor_hp',            jsonb_build_array('phone', 20),
      'email',               jsonb_build_array('email', 150),
      'pendidikan_terakhir', jsonb_build_array('last_education', 100),
      'institusi_pendidikan', jsonb_build_array('education_institution', 150),
      'program_studi',       jsonb_build_array('study_program', 100),
      'jenis_tenaga',        jsonb_build_array('health_worker_type', 80),
      'profesi',             jsonb_build_array('profession', 100),
      'jabatan',             jsonb_build_array('position', 100),
      'nomor_str',           jsonb_build_array('str_number', 60),
      'kode_formasi',        jsonb_build_array('formation_code', 40),
      'nama_formasi',        jsonb_build_array('formation_name', 150),
      'unit_penempatan',     jsonb_build_array('placement_unit', 150),
      'nomor_registrasi',    jsonb_build_array('registration_number', 60)
    ))
  LOOP
    IF length(COALESCE(v ->> (r.value ->> 0), '')) > (r.value ->> 1)::int THEN
      errs := array_append(errs, 'Kolom "' || r.key || '" terlalu panjang (maksimal ' || (r.value ->> 1) || ' karakter).');
    END IF;
  END LOOP;
  /* gelar gabungan depan+belakang maksimal 100 karakter */
  IF length(COALESCE(v_title, '')) > 100 THEN
    errs := array_append(errs, 'Gabungan gelar depan + gelar belakang terlalu panjang (maksimal 100 karakter).');
  END IF;

  /* ----- Normalisasi akhir yang sama dengan input manual ------------------ */
  v := _ts_applicant_body(v);

  RETURN jsonb_build_object('body', v, 'errors', to_jsonb(errs), 'warnings', to_jsonb(warns));
END;
$fn$;

-- ============================================================================
-- HELPER 3: cuplikan kanonik (teks) untuk pratinjau perubahan & audit
-- ============================================================================
CREATE OR REPLACE FUNCTION _ts_import_old_snapshot(p_a applicant_profiles)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  RETURN jsonb_build_object(
    'full_name', p_a.full_name,
    'academic_title', p_a.academic_title,
    'nik', p_a.nik,
    'place_of_birth', p_a.place_of_birth,
    'date_of_birth', to_char(p_a.date_of_birth, 'YYYY-MM-DD'),
    'gender', p_a.gender,
    'religion', p_a.religion,
    'marital_status', p_a.marital_status,
    'address', p_a.address,
    'phone', p_a.phone,
    'email', p_a.email,
    'last_education', p_a.last_education,
    'education_institution', p_a.education_institution,
    'study_program', p_a.study_program,
    'graduation_year', p_a.graduation_year::text,
    'gpa', p_a.gpa::text,
    'health_worker_type', p_a.health_worker_type,
    'profession', p_a.profession,
    'position', p_a.position,
    'str_number', p_a.str_number,
    'str_expiry', to_char(p_a.str_expiry, 'YYYY-MM-DD'),
    'work_experience', p_a.work_experience,
    'training_history', p_a.training_history,
    'competencies', p_a.competencies,
    'formation_code', p_a.formation_code,
    'formation_name', p_a.formation_name,
    'placement_unit', p_a.placement_unit,
    'registration_number', p_a.registration_number,
    'additional_info', p_a.additional_info);
END;
$fn$;

CREATE OR REPLACE FUNCTION _ts_import_new_snapshot(p_v jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  RETURN jsonb_build_object(
    'full_name', p_v ->> 'full_name',
    'academic_title', p_v ->> 'academic_title',
    'nik', p_v ->> 'nik',
    'place_of_birth', p_v ->> 'place_of_birth',
    'date_of_birth', p_v ->> 'date_of_birth',
    'gender', p_v ->> 'gender',
    'religion', p_v ->> 'religion',
    'marital_status', p_v ->> 'marital_status',
    'address', p_v ->> 'address',
    'phone', p_v ->> 'phone',
    'email', p_v ->> 'email',
    'last_education', p_v ->> 'last_education',
    'education_institution', p_v ->> 'education_institution',
    'study_program', p_v ->> 'study_program',
    'graduation_year', p_v ->> 'graduation_year',
    'gpa', p_v ->> 'gpa',
    'health_worker_type', p_v ->> 'health_worker_type',
    'profession', p_v ->> 'profession',
    'position', p_v ->> 'position',
    'str_number', p_v ->> 'str_number',
    'str_expiry', p_v ->> 'str_expiry',
    'work_experience', p_v ->> 'work_experience',
    'training_history', p_v ->> 'training_history',
    'competencies', p_v ->> 'competencies',
    'formation_code', p_v ->> 'formation_code',
    'formation_name', p_v ->> 'formation_name',
    'placement_unit', p_v ->> 'placement_unit',
    'registration_number', p_v ->> 'registration_number',
    'additional_info', p_v ->> 'additional_info');
END;
$fn$;

-- ============================================================================
-- FUNGSI UTAMA 1: PERIKSA (validasi + deteksi duplikat, TIDAK menyimpan)
-- p_rows : {"rows": [{"line": 2, "data": {kolom CSV...}}, ...]} (maks 1000)
-- p_policy : 'skip' (lewati duplikat) | 'update' (perbarui duplikat)
-- ============================================================================
CREATE OR REPLACE FUNCTION ts_applicant_import_check(p_token uuid, p_rows jsonb, p_policy text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record;
  v_policy text := COALESCE(btrim(COALESCE(p_policy, '')), 'skip');
  v_arr jsonb;
  n int; i int;
  r jsonb;
  line int;
  b jsonb;
  v_body jsonb;
  v_errors text[];
  v_status text;
  v_seen jsonb := '{}'::jsonb;
  v_exist_id uuid;
  v_ex_row applicant_profiles%ROWTYPE;
  v_diff jsonb;
  rows_out jsonb := '[]'::jsonb;
  cnt_valid int := 0;
  cnt_invalid int := 0;
  cnt_dup int := 0;
  cnt_warn int := 0;
  known_codes text[] := ARRAY[]::text[];
  known_units text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  IF v_policy NOT IN ('skip', 'update') THEN
    RAISE EXCEPTION 'Kebijakan impor tidak valid (gunakan "skip" atau "update").' USING ERRCODE = 'TS400';
  END IF;

  v_arr := COALESCE(p_rows -> 'rows', p_rows);
  IF v_arr IS NULL OR jsonb_typeof(v_arr) <> 'array' THEN
    RAISE EXCEPTION 'Struktur data impor tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  n := jsonb_array_length(v_arr);
  IF n = 0 THEN
    RAISE EXCEPTION 'Tidak ada baris data untuk diperiksa.' USING ERRCODE = 'TS400';
  END IF;
  IF n > 1000 THEN
    RAISE EXCEPTION 'Maksimal 1000 baris per pemanggilan (diterima %). Pisahkan berkas CSV menjadi bagian yang lebih kecil.', n USING ERRCODE = 'TS400';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT btrim(x.t) ORDER BY btrim(x.t)), ARRAY[]::text[])
    INTO known_codes
    FROM (SELECT btrim(formation_code) AS t FROM applicant_profiles
          WHERE formation_code IS NOT NULL AND btrim(formation_code) <> '') x;
  SELECT COALESCE(array_agg(DISTINCT btrim(x.t) ORDER BY btrim(x.t)), ARRAY[]::text[])
    INTO known_units
    FROM (SELECT btrim(placement_unit) AS t FROM applicant_profiles
          WHERE placement_unit IS NOT NULL AND btrim(placement_unit) <> '') x;

  i := 0;
  WHILE i < n LOOP
    r := v_arr -> i;
    line := COALESCE((r ->> 'line')::int, i + 2);
    b := _ts_import_body(r -> 'data', known_codes, known_units);
    v_body := b -> 'body';
    v_errors := ARRAY(SELECT jsonb_array_elements_text(b -> 'errors'));
    v_status := CASE WHEN array_length(v_errors, 1) IS NULL THEN 'valid' ELSE 'invalid' END;

    /* Duplikat di dalam berkas (baris lebih dulu yang meng klaim kunci) */
    IF v_status = 'valid' THEN
      IF (COALESCE(v_body ->> 'nik', '') <> '' AND v_seen ? ('n:' || (v_body ->> 'nik')))
         OR (COALESCE(v_body ->> 'registration_number', '') <> '' AND v_seen ? ('r:' || (v_body ->> 'registration_number')))
         OR (COALESCE(v_body ->> 'full_name', '') <> '' AND COALESCE(v_body ->> 'date_of_birth', '') <> ''
             AND v_seen ? ('d:' || lower(v_body ->> 'full_name') || '|' || (v_body ->> 'date_of_birth'))) THEN
        v_status := 'duplicate';
      END IF;
    END IF;

    IF v_status = 'valid' THEN
      IF COALESCE(v_body ->> 'nik', '') <> '' THEN
        v_seen := v_seen || jsonb_build_object('n:' || (v_body ->> 'nik'), line);
      END IF;
      IF COALESCE(v_body ->> 'registration_number', '') <> '' THEN
        v_seen := v_seen || jsonb_build_object('r:' || (v_body ->> 'registration_number'), line);
      END IF;
      IF COALESCE(v_body ->> 'full_name', '') <> '' AND COALESCE(v_body ->> 'date_of_birth', '') <> '' THEN
        v_seen := v_seen || jsonb_build_object('d:' || lower(v_body ->> 'full_name') || '|' || (v_body ->> 'date_of_birth'), line);
      END IF;
    END IF;

    /* Duplikat terhadap database (NIK > nomor registrasi > nama+tanggal lahir) */
    v_exist_id := NULL;
    v_ex_row := NULL;
    IF v_status <> 'invalid' THEN
      IF COALESCE(v_body ->> 'nik', '') <> '' THEN
        SELECT a.id INTO v_exist_id FROM applicant_profiles a
          WHERE a.nik = (v_body ->> 'nik') ORDER BY a.created_at LIMIT 1;
      END IF;
      IF v_exist_id IS NULL AND COALESCE(v_body ->> 'registration_number', '') <> '' THEN
        SELECT a.id INTO v_exist_id FROM applicant_profiles a
          WHERE a.registration_number = (v_body ->> 'registration_number') ORDER BY a.created_at LIMIT 1;
      END IF;
      IF v_exist_id IS NULL AND COALESCE(v_body ->> 'full_name', '') <> '' AND COALESCE(v_body ->> 'date_of_birth', '') <> '' THEN
        SELECT a.id INTO v_exist_id FROM applicant_profiles a
          WHERE lower(a.full_name) = lower(v_body ->> 'full_name')
            AND a.date_of_birth = (v_body ->> 'date_of_birth')::date
          ORDER BY a.created_at LIMIT 1;
      END IF;
      IF v_exist_id IS NOT NULL THEN
        SELECT * INTO v_ex_row FROM applicant_profiles WHERE id = v_exist_id;
        v_status := 'duplicate';
        v_diff := _ts_json_diff(_ts_import_old_snapshot(v_ex_row), _ts_import_new_snapshot(v_body));
      END IF;
    END IF;

    IF v_status = 'valid' THEN cnt_valid := cnt_valid + 1;
    ELSIF v_status = 'invalid' THEN cnt_invalid := cnt_invalid + 1;
    ELSE cnt_dup := cnt_dup + 1;
    END IF;
    IF jsonb_array_length(b -> 'warnings') > 0 THEN cnt_warn := cnt_warn + 1; END IF;

    rows_out := rows_out || jsonb_build_object(
      'line', line,
      'status', v_status,
      'errors', b -> 'errors',
      'warnings', b -> 'warnings',
      'name', v_body ->> 'full_name',
      'nik', v_body ->> 'nik',
      'registration_number', v_body ->> 'registration_number',
      'duplicate_of', CASE WHEN v_ex_row.id IS NOT NULL THEN jsonb_build_object(
        'id', v_ex_row.id, 'full_name', v_ex_row.full_name,
        'nik', v_ex_row.nik, 'registration_number', v_ex_row.registration_number) END,
      'changes', CASE WHEN v_ex_row.id IS NOT NULL THEN v_diff END
    );
    i := i + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'total', n, 'valid', cnt_valid, 'invalid', cnt_invalid,
      'duplicate', cnt_dup, 'warning', cnt_warn, 'policy', v_policy),
    'rows', rows_out,
    'known_formations', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name) ORDER BY t.code), '[]'::jsonb)
      FROM (SELECT btrim(formation_code) AS code, MAX(btrim(formation_name)) AS name
            FROM applicant_profiles
            WHERE formation_code IS NOT NULL AND btrim(formation_code) <> ''
            GROUP BY btrim(formation_code)) t),
    'known_units', (
      SELECT COALESCE(jsonb_agg(DISTINCT u.t ORDER BY u.t), '[]'::jsonb)
      FROM (SELECT btrim(placement_unit) AS t FROM applicant_profiles
            WHERE placement_unit IS NOT NULL AND btrim(placement_unit) <> '') u)
  );
END;
$fn$;

-- ============================================================================
-- FUNGSI UTAMA 2: EKSEKUSI IMPOR (khusus Superadmin)
-- Setiap baris dieksekusi dalam subtransaksinya sendiri: baris yang gagal
-- dilaporkan tanpa menggagalkan baris lain. Seluruh hasil dilaporkan lengkap.
-- Kebijakan: 'skip' = lewati duplikat; 'update' = perbarui profil yang cocok
-- (kolom foto dan pembuat data TIDAK pernah diubah oleh impor).
-- ============================================================================
CREATE OR REPLACE FUNCTION ts_applicant_import_apply(p_token uuid, p_rows jsonb, p_policy text,
  p_ip text, p_ua text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_ctx record;
  v_policy text := COALESCE(btrim(COALESCE(p_policy, '')), 'skip');
  v_arr jsonb;
  n int; i int;
  r jsonb;
  line int;
  b jsonb;
  v_body jsonb;
  v_errors text[];
  v_status text;
  v_seen jsonb := '{}'::jsonb;
  v_exist_id uuid;
  v_ex_row applicant_profiles%ROWTYPE;
  v_new_id uuid;
  v_diff jsonb;
  rows_out jsonb := '[]'::jsonb;
  failed_out jsonb := '[]'::jsonb;
  cnt_ins int := 0;
  cnt_upd int := 0;
  cnt_skip int := 0;
  cnt_fail int := 0;
  known_codes text[] := ARRAY[]::text[];
  known_units text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_ctx FROM _ts_ctx(p_token);
  PERFORM _ts_check_role(v_ctx.role, ARRAY['superadmin']);

  IF v_policy NOT IN ('skip', 'update') THEN
    RAISE EXCEPTION 'Kebijakan impor tidak valid (gunakan "skip" atau "update").' USING ERRCODE = 'TS400';
  END IF;

  v_arr := COALESCE(p_rows -> 'rows', p_rows);
  IF v_arr IS NULL OR jsonb_typeof(v_arr) <> 'array' THEN
    RAISE EXCEPTION 'Struktur data impor tidak valid.' USING ERRCODE = 'TS400';
  END IF;
  n := jsonb_array_length(v_arr);
  IF n = 0 THEN
    RAISE EXCEPTION 'Tidak ada baris data untuk diimpor.' USING ERRCODE = 'TS400';
  END IF;
  IF n > 1000 THEN
    RAISE EXCEPTION 'Maksimal 1000 baris per pemanggilan (diterima %).', n USING ERRCODE = 'TS400';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT btrim(x.t) ORDER BY btrim(x.t)), ARRAY[]::text[])
    INTO known_codes
    FROM (SELECT btrim(formation_code) AS t FROM applicant_profiles
          WHERE formation_code IS NOT NULL AND btrim(formation_code) <> '') x;
  SELECT COALESCE(array_agg(DISTINCT btrim(x.t) ORDER BY btrim(x.t)), ARRAY[]::text[])
    INTO known_units
    FROM (SELECT btrim(placement_unit) AS t FROM applicant_profiles
          WHERE placement_unit IS NOT NULL AND btrim(placement_unit) <> '') x;

  i := 0;
  WHILE i < n LOOP
    r := v_arr -> i;
    line := COALESCE((r ->> 'line')::int, i + 2);
    b := _ts_import_body(r -> 'data', known_codes, known_units);
    v_body := b -> 'body';
    v_errors := ARRAY(SELECT jsonb_array_elements_text(b -> 'errors'));
    v_status := CASE WHEN array_length(v_errors, 1) IS NULL THEN 'valid' ELSE 'invalid' END;

    /* Duplikat di dalam berkas */
    IF v_status = 'valid' THEN
      IF (COALESCE(v_body ->> 'nik', '') <> '' AND v_seen ? ('n:' || (v_body ->> 'nik')))
         OR (COALESCE(v_body ->> 'registration_number', '') <> '' AND v_seen ? ('r:' || (v_body ->> 'registration_number')))
         OR (COALESCE(v_body ->> 'full_name', '') <> '' AND COALESCE(v_body ->> 'date_of_birth', '') <> ''
             AND v_seen ? ('d:' || lower(v_body ->> 'full_name') || '|' || (v_body ->> 'date_of_birth'))) THEN
        v_status := 'duplicate';
        cnt_skip := cnt_skip + 1;
        rows_out := rows_out || jsonb_build_object('line', line, 'status', 'skipped',
          'reason', 'Duplikat di dalam berkas CSV (sudah diproses pada baris lain).', 'id', NULL);
        failed_out := failed_out || jsonb_build_object('line', line,
          'name', v_body ->> 'full_name', 'nik', v_body ->> 'nik',
          'registration_number', v_body ->> 'registration_number',
          'reasons', to_jsonb(ARRAY['Duplikat di dalam berkas CSV (sudah diproses pada baris lain).']));
      END IF;
    END IF;

    IF v_status = 'valid' THEN
      IF COALESCE(v_body ->> 'nik', '') <> '' THEN
        v_seen := v_seen || jsonb_build_object('n:' || (v_body ->> 'nik'), line);
      END IF;
      IF COALESCE(v_body ->> 'registration_number', '') <> '' THEN
        v_seen := v_seen || jsonb_build_object('r:' || (v_body ->> 'registration_number'), line);
      END IF;
      IF COALESCE(v_body ->> 'full_name', '') <> '' AND COALESCE(v_body ->> 'date_of_birth', '') <> '' THEN
        v_seen := v_seen || jsonb_build_object('d:' || lower(v_body ->> 'full_name') || '|' || (v_body ->> 'date_of_birth'), line);
      END IF;
    END IF;

    /* Duplikat terhadap database */
    v_exist_id := NULL;
    IF v_status = 'valid' THEN
      IF COALESCE(v_body ->> 'nik', '') <> '' THEN
        SELECT a.id INTO v_exist_id FROM applicant_profiles a
          WHERE a.nik = (v_body ->> 'nik') ORDER BY a.created_at LIMIT 1;
      END IF;
      IF v_exist_id IS NULL AND COALESCE(v_body ->> 'registration_number', '') <> '' THEN
        SELECT a.id INTO v_exist_id FROM applicant_profiles a
          WHERE a.registration_number = (v_body ->> 'registration_number') ORDER BY a.created_at LIMIT 1;
      END IF;
      IF v_exist_id IS NULL AND COALESCE(v_body ->> 'full_name', '') <> '' AND COALESCE(v_body ->> 'date_of_birth', '') <> '' THEN
        SELECT a.id INTO v_exist_id FROM applicant_profiles a
          WHERE lower(a.full_name) = lower(v_body ->> 'full_name')
            AND a.date_of_birth = (v_body ->> 'date_of_birth')::date
          ORDER BY a.created_at LIMIT 1;
      END IF;
    END IF;

    IF v_status = 'invalid' THEN
      cnt_fail := cnt_fail + 1;
      rows_out := rows_out || jsonb_build_object('line', line, 'status', 'failed', 'reason', NULL, 'id', NULL);
      failed_out := failed_out || jsonb_build_object('line', line,
        'name', v_body ->> 'full_name', 'nik', v_body ->> 'nik',
        'registration_number', v_body ->> 'registration_number',
        'reasons', b -> 'errors');

    ELSIF v_status = 'valid' AND v_exist_id IS NOT NULL THEN
      SELECT * INTO v_ex_row FROM applicant_profiles WHERE id = v_exist_id;
      IF v_policy = 'skip' THEN
        cnt_skip := cnt_skip + 1;
        rows_out := rows_out || jsonb_build_object('line', line, 'status', 'skipped',
          'reason', 'Sudah terdaftar: ' || v_ex_row.full_name ||
                    CASE WHEN COALESCE(v_ex_row.registration_number, '') <> ''
                         THEN ' (reg. ' || v_ex_row.registration_number || ')' ELSE '' END || '.',
          'id', v_ex_row.id);
      ELSE
        BEGIN
          v_diff := _ts_json_diff(_ts_import_old_snapshot(v_ex_row), _ts_import_new_snapshot(v_body));
          UPDATE applicant_profiles SET
            full_name             = v_body ->> 'full_name',
            academic_title        = v_body ->> 'academic_title',
            nik                   = v_body ->> 'nik',
            place_of_birth        = v_body ->> 'place_of_birth',
            date_of_birth         = (v_body ->> 'date_of_birth')::date,
            gender                = v_body ->> 'gender',
            religion              = v_body ->> 'religion',
            marital_status        = v_body ->> 'marital_status',
            address               = v_body ->> 'address',
            phone                 = v_body ->> 'phone',
            email                 = v_body ->> 'email',
            last_education        = v_body ->> 'last_education',
            education_institution = v_body ->> 'education_institution',
            study_program         = v_body ->> 'study_program',
            graduation_year       = NULLIF(v_body ->> 'graduation_year', '')::smallint,
            gpa                   = NULLIF(v_body ->> 'gpa', '')::numeric,
            health_worker_type    = v_body ->> 'health_worker_type',
            profession            = v_body ->> 'profession',
            position              = v_body ->> 'position',
            str_number            = v_body ->> 'str_number',
            str_expiry            = (v_body ->> 'str_expiry')::date,
            work_experience       = v_body ->> 'work_experience',
            training_history      = v_body ->> 'training_history',
            competencies          = v_body ->> 'competencies',
            formation_code        = v_body ->> 'formation_code',
            formation_name        = v_body ->> 'formation_name',
            placement_unit        = v_body ->> 'placement_unit',
            registration_number   = v_body ->> 'registration_number',
            additional_info       = v_body ->> 'additional_info'
          WHERE id = v_ex_row.id;
          PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_UPDATED', 'applicant_profile', v_ex_row.id::text,
            'Profil pelamar "' || v_ex_row.full_name || '" diperbarui melalui impor CSV (' ||
            array_to_string(ARRAY(SELECT jsonb_object_keys(v_diff)), ', ') || ').',
            v_diff, NULL, p_ip, p_ua);
          cnt_upd := cnt_upd + 1;
          rows_out := rows_out || jsonb_build_object('line', line, 'status', 'updated',
            'reason', CASE WHEN v_diff = '{}'::jsonb
                      THEN 'Sudah terdaftar; tidak ada perubahan data.'
                      ELSE 'Sudah terdaftar; diperbarui (' ||
                           array_to_string(ARRAY(SELECT jsonb_object_keys(v_diff)), ', ') || ').'
                      END,
            'id', v_ex_row.id);
        EXCEPTION WHEN OTHERS THEN
          cnt_fail := cnt_fail + 1;
          rows_out := rows_out || jsonb_build_object('line', line, 'status', 'failed', 'reason', SQLERRM, 'id', NULL);
          failed_out := failed_out || jsonb_build_object('line', line,
            'name', v_body ->> 'full_name', 'nik', v_body ->> 'nik',
            'registration_number', v_body ->> 'registration_number',
            'reasons', to_jsonb(ARRAY[SQLERRM]));
        END;
      END IF;

    ELSIF v_status = 'valid' THEN
      BEGIN
        INSERT INTO applicant_profiles (
          full_name, academic_title, nik, place_of_birth, date_of_birth, gender,
          religion, marital_status, address, phone, email,
          last_education, education_institution, study_program, graduation_year, gpa,
          health_worker_type, profession, position, str_number, str_expiry,
          work_experience, training_history, competencies,
          formation_code, formation_name, placement_unit, registration_number,
          additional_info, created_by
        ) VALUES (
          v_body ->> 'full_name', v_body ->> 'academic_title', v_body ->> 'nik',
          v_body ->> 'place_of_birth',
          NULLIF(v_body ->> 'date_of_birth', '')::date,
          v_body ->> 'gender',
          v_body ->> 'religion', v_body ->> 'marital_status', v_body ->> 'address',
          v_body ->> 'phone', v_body ->> 'email',
          v_body ->> 'last_education', v_body ->> 'education_institution',
          v_body ->> 'study_program',
          NULLIF(v_body ->> 'graduation_year', '')::smallint,
          NULLIF(v_body ->> 'gpa', '')::numeric,
          v_body ->> 'health_worker_type', v_body ->> 'profession', v_body ->> 'position',
          v_body ->> 'str_number', NULLIF(v_body ->> 'str_expiry', '')::date,
          v_body ->> 'work_experience', v_body ->> 'training_history', v_body ->> 'competencies',
          v_body ->> 'formation_code', v_body ->> 'formation_name', v_body ->> 'placement_unit',
          v_body ->> 'registration_number', v_body ->> 'additional_info', v_ctx.user_id
        ) RETURNING id INTO v_new_id;
        PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_IMPORTED', 'applicant_profile', v_new_id::text,
          'Profil pelamar "' || (v_body ->> 'full_name') || '" ditambahkan melalui impor CSV.',
          NULL,
          jsonb_build_object('full_name', v_body ->> 'full_name',
                             'formation_code', v_body ->> 'formation_code',
                             'placement_unit', v_body ->> 'placement_unit'), p_ip, p_ua);
        cnt_ins := cnt_ins + 1;
        rows_out := rows_out || jsonb_build_object('line', line, 'status', 'inserted', 'reason', NULL, 'id', v_new_id);
      EXCEPTION WHEN OTHERS THEN
        cnt_fail := cnt_fail + 1;
        rows_out := rows_out || jsonb_build_object('line', line, 'status', 'failed', 'reason', SQLERRM, 'id', NULL);
        failed_out := failed_out || jsonb_build_object('line', line,
          'name', v_body ->> 'full_name', 'nik', v_body ->> 'nik',
          'registration_number', v_body ->> 'registration_number',
          'reasons', to_jsonb(ARRAY[SQLERRM]));
      END;
    END IF;
    i := i + 1;
  END LOOP;

  PERFORM _ts_audit(v_ctx.user_id, v_ctx.role, 'APPLICANT_IMPORT', 'applicant_import', NULL,
    'Impor CSV Profil Pelamar: ' || cnt_ins || ' ditambahkan, ' || cnt_upd ||
    ' diperbarui, ' || cnt_skip || ' dilewati, ' || cnt_fail || ' gagal (kebijakan: ' || v_policy || ').',
    NULL,
    jsonb_build_object('total', n, 'inserted', cnt_ins, 'updated', cnt_upd,
                       'skipped', cnt_skip, 'failed', cnt_fail, 'policy', v_policy,
                       'imported_at', to_char(now(), 'YYYY-MM-DD HH24:MI:SS')),
    p_ip, p_ua);

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'total', n, 'inserted', cnt_ins, 'updated', cnt_upd,
      'skipped', cnt_skip, 'failed', cnt_fail,
      'policy', v_policy, 'imported_at', to_char(now(), 'YYYY-MM-DD HH24:MI:SS')),
    'rows', rows_out,
    'failed', failed_out);
END;
$fn$;

-- ============================================================================
-- PENGUNCIAN HAK AKSES ts_app UNTUK FUNGSI BARU
-- (REVOKE dari PUBLIC + GRANT EXECUTE ke ts_app, konsisten dengan berkas lain)
-- ============================================================================
SELECT ts_grant_app_role();
