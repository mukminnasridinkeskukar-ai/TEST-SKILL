/* ==========================================================================
   TEST-SKILL - API dispatcher sisi klien (backend = Neon PostgreSQL)
   --------------------------------------------------------------------------
   Menggantikan backend Node: setiap endpoint /api/* dipetakan ke pemanggilan
   satu fungsi PL/pgSQL (api/db/backend.sql) melalui assets/js/neon-client.mjs.
   Peran, sesi, dan audit tetap divalidasi DI DALAM database, sehingga
   dispatcher ini hanya lapisan "penerjemah" untuk assets/js/app.js.

   Kontrak error sama seperti server Node lama:
     err.status  = kode HTTP (400/401/403/404/409/413/423/429/500/0)
     err.code    = 'TSxxx' / 'DUPLICATE' / 'UNAUTHENTICATED' / 'NETWORK_ERROR'
     err.message = pesan bahasa Indonesia siap tampil
   ========================================================================== */
'use strict';

/* ------------------------------ Token sesi -------------------------------- */
/* Token sesi TIDAK disimpan di localStorage/sessionStorage (dilarang).
   Sesi itu senditi disimpan SERVER-SIDE di tabel app_sessions (Neon) dengan
   kedaluwarsa dan token_version; peramban hanya membawa token lewat COOKIE
   Secure + SameSite=Strict tanpa masa kedaluwarsa (hilang saat peramban
   ditutup, setara sessionStorage, tetap bertahan saat reload).
   Catatan: flag HttpOnly tidak dapat dipasang dari JavaScript pada hosting
   statis GitHub Pages; risikonya dimitigasi karena token UUID buram hanya
   berlaku untuk fungsi ts_* yang sesinya divalidasi di dalam database. */
const TS_COOKIE_NAME = 'ts_token';
const TS_COOKIE_FLAGS = '; path=/; SameSite=Strict; Secure';

function tsToken() {
  try {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + TS_COOKIE_NAME + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  } catch (_) { return ''; }
}
function tsSetToken(token) {
  try {
    if (token) {
      document.cookie = TS_COOKIE_NAME + '=' + encodeURIComponent(token) + TS_COOKIE_FLAGS;
    } else {
      document.cookie = TS_COOKIE_NAME + '=; Max-Age=0' + TS_COOKIE_FLAGS;
    }
  } catch (_) { /* abaikan */ }
}

/* ------------------------------ Error -------------------------------------- */
function netError() {
  const e = new Error(
    'Tidak dapat menghubungi database Neon. ' +
    'Periksa: (1) koneksi internet aktif, ' +
    '(2) nilai DATABASE_URL pada assets/js/config.js sesuai hasil "npm run approle", ' +
    '(3) database Neon Anda aktif (lihat docs/MULAI-CEPAT-DEPLOY.md).'
  );
  e.status = 0;
  e.code = 'NETWORK_ERROR';
  return e;
}

function tsErr(message, code, status) {
  const e = new Error(message);
  e.code = code;
  e.status = status;
  return e;
}

function mapDbError(err) {
  const code = err && err.code;
  if (code && /^TS(\d{3})$/.test(code)) {
    return tsErr(err.message || 'Terjadi kesalahan.', code, parseInt(code.slice(2), 10));
  }
  if (code === '23505') {
    return tsErr('Data sudah ada (melanggar keunikan data).', 'DUPLICATE', 409);
  }
  const msg = String((err && err.message) || '');
  if (/^Error connecting to database|Failed to fetch|NetworkError|load failed/i.test(msg)) {
    return netError();
  }
  return tsErr(msg || 'Terjadi kesalahan pada server. Coba lagi beberapa saat.', (code || 'SERVER_ERROR'), 500);
}

/* ------------------------------ Jembatan DB -------------------------------- */
async function dbReady() {
  if (!window.TS_DB) {
    // Modul neon-client.mjs mungkin belum selesai dimuat.
    for (let i = 0; i < 60 && !window.TS_DB; i++) {
      await new Promise(r => setTimeout(r, 50));
    }
  }
  if (!window.TS_DB) throw netError();
  await window.TS_DB.ready;
}

async function dbq(sql, params) {
  await dbReady();
  try {
    return await window.TS_DB.query(sql, params || []);
  } catch (err) {
    throw mapDbError(err);
  }
}

function callFn(name, types, params) {
  const ph = types.map((t, i) => '$' + (i + 1) + '::' + t).join(', ');
  return dbq('SELECT ' + name + '(' + ph + ') AS r', params).then(rows => rows[0] && rows[0].r);
}

/* --------------------------- Util parameter -------------------------------- */
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
function nullable(v) { return (v === undefined || v === null || v === '') ? null : v; }
function optUuid(v) { const n = nullable(v); return (n && UUID_RE.test(String(n))) ? String(n) : null; }
function optInt(v, dflt) {
  const n = parseInt(v, 10);
  return isNaN(n) ? dflt : n;
}
function optText(v) { const n = nullable(v); return n === null ? null : String(n); }

/* ------------------------------ Router ------------------------------------- */
function TSRouter() { this.routes = []; }
TSRouter.prototype.addRoute = function (method, pattern, handler, opts) {
  this.routes.push({ method: method.toUpperCase(), parts: pattern.split('/').filter(Boolean), handler, opts: opts || {} });
};
TSRouter.prototype.get = function (p, h, o) { this.addRoute('GET', p, h, o); };
TSRouter.prototype.post = function (p, h, o) { this.addRoute('POST', p, h, o); };
TSRouter.prototype.put = function (p, h, o) { this.addRoute('PUT', p, h, o); };
TSRouter.prototype.delete = function (p, h, o) { this.addRoute('DELETE', p, h, o); };
TSRouter.prototype.match = function (method, path) {
  const parts = path.split('/').filter(Boolean);
  const upper = method.toUpperCase();
  for (const r of this.routes) {
    if (r.method !== upper) continue;
    if (r.parts.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      const p = r.parts[i];
      if (p.startsWith(':')) {
        try { params[p.slice(1)] = decodeURIComponent(parts[i]); } catch (_) { params[p.slice(1)] = parts[i]; }
      } else if (p !== parts[i]) { ok = false; break; }
    }
    if (ok) return { handler: r.handler, opts: r.opts, params };
  }
  return null;
};

/* --------------------------- Hydrasi avatar & foto pelamar ------------------ */
const avatarCache = new Map();
const photoCache = new Map();

async function fetchAvatar(ref) {
  if (avatarCache.has(ref)) return avatarCache.get(ref);
  const p = (async () => {
    try {
      const data = await callFn('ts_avatar_read', ['uuid', 'text'], [tsToken(), ref]);
      if (!data || !data.data) return null;
      return 'data:' + (data.mime_type || 'image/jpeg') + ';base64,' + data.data;
    } catch (_) { return null; }
  })();
  avatarCache.set(ref, p);
  const val = await p;
  if (val === null) avatarCache.delete(ref);
  return val;
}

/* Foto pelamar dibaca lewat ts_applicant_photo_read (hanya Superadmin &
   Penguji yang login; akun peserta ditolak di dalam database). */
async function fetchApplicantPhoto(ref) {
  if (photoCache.has(ref)) return photoCache.get(ref);
  const p = (async () => {
    try {
      const data = await callFn('ts_applicant_photo_read', ['uuid', 'text'], [tsToken(), ref]);
      if (!data || !data.data) return null;
      return 'data:' + (data.mime_type || 'image/jpeg') + ';base64,' + data.data;
    } catch (_) { return null; }
  })();
  photoCache.set(ref, p);
  const val = await p;
  if (val === null) photoCache.delete(ref);
  return val;
}

/** Ganti avatar_path/avatar_url (referensi db:) menjadi data: URL sebelum render */
async function hydrateAvatars(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (const item of value) await hydrateAvatars(item);
    return value;
  }
  for (const k of Object.keys(value)) {
    const v = value[k];
    // Hanya avatar_url yang diubah menjadi data: URL; avatar_path tetap
    // menyimpan referensi mentah (mis. 'db:<uuid>') untuk keperluan simpan.
    if (k === 'avatar_url' && typeof v === 'string' && v) {
      let ref = null;
      if (/^db:/.test(v)) ref = v.slice(3);
      else if (/^\/api\/blob\//.test(v)) ref = v.slice('/api/blob/'.length);
      if (ref && UUID_RE.test(ref)) {
        const url = await fetchAvatar(ref);
        if (url) value[k] = url;
      }
      continue;
    }
    if (k === 'photo_url' && typeof v === 'string' && v) {
      let ref = null;
      if (/^db:/.test(v)) ref = v.slice(3);
      else if (/^\/api\/applicant-blob\//.test(v)) ref = v.slice('/api/applicant-blob/'.length);
      if (ref && UUID_RE.test(ref)) {
        const url = await fetchApplicantPhoto(ref);
        if (url) value[k] = url;
      }
      continue;
    }
    if (v && typeof v === 'object') await hydrateAvatars(v);
  }
  return value;
}

/* --------------------------- Ekspor berkas ---------------------------------- */
function csvEscape(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function toCSV(columns, rows) {
  const head = columns.map(c => csvEscape(c.label)).join(',');
  const body = rows.map(r => columns.map(c => csvEscape(r[c.key])).join(',')).join('\r\n');
  return '\uFEFF' + head + '\r\n' + body + '\r\n';
}

function buildXLSX(title, columns, rows) {
  const XLSX = window.XLSX;
  if (!XLSX) throw tsErr('Pustaka ekspor Excel tidak terjangkau. Gunakan format CSV.', 'NO_XLSX', 500);
  const wb = XLSX.utils.book_new();
  const aoa = [[title], []]
    .concat([columns.map(c => c.label)])
    .concat(rows.map(r => columns.map(c => (r[c.key] === null || r[c.key] === undefined) ? '' : r[c.key])));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map(c => ({ wch: Math.max(10, Math.min(45, String(c.label).length + 6)) }));
  XLSX.utils.book_append_sheet(wb, ws, String(title || 'Laporan').slice(0, 28));
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function dateStamp() { return new Date().toISOString().slice(0, 10); }

/* ------------------------------ Router API --------------------------------- */
const ROUTER = new TSRouter();
const UA = (typeof navigator !== 'undefined' && navigator.userAgent) || 'test-skill';
const SA = { roles: ['superadmin'] };
const EX = { roles: ['penguji'] };
const PE = { roles: ['peserta'] };
const SAEX = { roles: ['superadmin', 'penguji'] };
const SAEXPE = { roles: ['superadmin', 'penguji', 'peserta'] };
const PUBLIC = { public: true };

/* ---- Auth ---- */
ROUTER.addRoute('POST', '/api/auth/login', async (ctx) => {
  const data = await callFn('ts_login', ['text', 'text', 'text', 'text'],
    [String(ctx.body.username || ''), String(ctx.body.password || ''), null, UA]);
  // ts_login mengembalikan __error untuk kegagalan login agar audit LOGIN_FAILED
  // tetap tersimpan (RAISE akan mengembalikan seluruh transaksi fungsi).
  if (data && data.__error) {
    const code = String(data.__error.code || 'TS400');
    throw tsErr(data.__error.message || 'Login gagal.', code, parseInt(code.slice(2), 10) || 400);
  }
  tsSetToken(data.token);
  return { user: data.user, must_change_password: data.must_change_password };
}, PUBLIC);

ROUTER.get('/api/health', async () => {
  await dbq('SELECT 1 AS ok');
  return { status: 'ok', service: 'TEST-SKILL (Neon backend)', time: new Date().toISOString() };
}, PUBLIC);

ROUTER.get('/api/auth/me', async () => {
  const data = await callFn('ts_me', ['uuid'], [tsToken()]);
  await hydrateAvatars(data);
  return data;
});

ROUTER.post('/api/auth/logout', async () => {
  try { await callFn('ts_logout', ['uuid', 'text', 'text'], [tsToken() || null, null, UA]); }
  catch (_) { /* abaikan */ }
  tsSetToken('');
  return { logged_out: true };
});

ROUTER.post('/api/auth/change-password', async (ctx) => {
  const data = await callFn('ts_change_password', ['uuid', 'text', 'text', 'text', 'text'],
    [tsToken(), String(ctx.body.current_password || ''), String(ctx.body.new_password || ''), null, UA]);
  // Backend sudah menonaktifkan penanda wajib-ganti-sandi; sinkronkan sesi lokal.
  if (typeof S !== 'undefined' && S.user) S.user.must_change_password = false;
  return data;
});

/* ---- Dashboard ---- */
ROUTER.get('/api/dashboard/me', async () => {
  return await callFn('ts_dashboard', ['uuid'], [tsToken()]);
});

/* ---- Peserta ---- */
ROUTER.get('/api/participants/me/dashboard', async () => {
  const data = await callFn('ts_participant_dashboard', ['uuid'], [tsToken()]);
  await hydrateAvatars(data);
  return data;
}, PE);

ROUTER.get('/api/participants/me/profile', async () => {
  const data = await callFn('ts_participant_profile', ['uuid'], [tsToken()]);
  await hydrateAvatars(data);
  return data;
}, PE);

ROUTER.put('/api/participants/me/profile', async (ctx) => {
  const data = await callFn('ts_participant_profile_update', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
  await hydrateAvatars(data);
  return data;
}, PE);

ROUTER.get('/api/participants/me/skills', async () => {
  return await callFn('ts_participant_skills', ['uuid'], [tsToken()]);
}, PE);

ROUTER.get('/api/participants/me/results', async () => {
  return await callFn('ts_participant_results', ['uuid'], [tsToken()]);
}, PE);

ROUTER.get('/api/participants', async (ctx) => {
  const data = await callFn('ts_participants_list', ['uuid', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optText(ctx.query.unit), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
  await hydrateAvatars(data);
  return data;
}, SA);

ROUTER.get('/api/participants/:id', async (ctx) => {
  const data = await callFn('ts_participant_detail', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.params.id)]);
  await hydrateAvatars(data);
  return data;
}, SA);

/* ---- Avatar ---- */
ROUTER.post('/api/avatar', async (ctx) => {
  let file = null;
  if (ctx.formData) {
    file = ctx.formData.get('avatar');
  }
  if (!file || !file.arrayBuffer) {
    throw tsErr('Berkas avatar wajib dipilih (kolom "avatar").', 'NO_FILE', 400);
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, buf.subarray(i, Math.min(i + CHUNK, buf.length)));
  }
  const data = await callFn('ts_avatar_upload',
    ['uuid', 'uuid', 'text', 'text', 'text', 'text', 'text'],
    [tsToken(),
     optUuid(ctx.formData && ctx.formData.get('participant_id')),
     file.name || 'avatar',
     file.type || 'image/jpeg',
     btoa(binary), null, UA]);
  await hydrateAvatars(data);
  return data;
}, { roles: ['peserta', 'superadmin'] });

ROUTER.get('/api/avatars/:filename', async () => {
  throw tsErr('Avatar tidak ditemukan.', 'NOT_FOUND', 404);
});

ROUTER.get('/api/blob/:id', async (ctx) => {
  const ref = ctx.params.id;
  if (!UUID_RE.test(ref || '')) throw tsErr('ID berkas tidak valid.', 'BAD_ID', 400);
  const data = await callFn('ts_avatar_read', ['uuid', 'text'], [tsToken(), ref]);
  return data;
});

/* ---- Penguji ---- */
ROUTER.get('/api/examiners/me/participants', async (ctx) => {
  const data = await callFn('ts_examiner_participants', ['uuid', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optText(ctx.query.status), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
  await hydrateAvatars(data);
  return data;
}, EX);

ROUTER.get('/api/examiners/me/participants/:id', async (ctx) => {
  const data = await callFn('ts_examiner_participant', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.params.id)]);
  await hydrateAvatars(data);
  return data;
}, EX);

ROUTER.get('/api/examiners/me/schedules', async () => {
  return await callFn('ts_examiner_schedules', ['uuid'], [tsToken()]);
}, EX);

ROUTER.get('/api/examiners/me/assessment-queue', async () => {
  return await callFn('ts_examiner_queue', ['uuid'], [tsToken()]);
}, EX);

ROUTER.post('/api/examiners/me/penetapan', async (ctx) => {
  return await callFn('ts_examiner_penetapan', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, EX);

ROUTER.put('/api/examiners/me/penetapan/:id', async (ctx) => {
  return await callFn('ts_examiner_penetapan_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, EX);

ROUTER.get('/api/examiners/me/competencies', async (ctx) => {
  return await callFn('ts_examiner_competencies', ['uuid', 'uuid', 'text'],
    [tsToken(), optUuid(ctx.query.skill_id), optText(ctx.query.q)]);
}, EX);

/* ---- Penilaian ---- */
ROUTER.get('/api/assessments', async (ctx) => {
  const data = await callFn('ts_assessment_get', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.query.participant_skill_id)]);
  await hydrateAvatars(data);
  return data;
}, EX);

ROUTER.post('/api/assessments/start', async (ctx) => {
  return await callFn('ts_assessment_start', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.body.participant_skill_id), null, UA]);
}, EX);

ROUTER.put('/api/assessments/:id/draft', async (ctx) => {
  return await callFn('ts_assessment_save_draft', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, EX);

ROUTER.post('/api/assessments/:id/finalize', async (ctx) => {
  return await callFn('ts_assessment_finalize', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, EX);

/* ---- Hasil ujian ---- */
ROUTER.get('/api/results/export', async (ctx) => {
  const data = await callFn('ts_results_export',
    ['uuid', 'text', 'uuid', 'text', 'text', 'text', 'text', 'text'],
    [tsToken(), optText(ctx.query.q), optUuid(ctx.query.skill_id), optText(ctx.query.status),
     optText(ctx.query.unit), optText(ctx.query.date_from), optText(ctx.query.date_to),
     (ctx.query.format || 'csv').toLowerCase()]);
  const columns = [
    { key: 'peserta', label: 'Nama Peserta' }, { key: 'username', label: 'Username' },
    { key: 'nik', label: 'NIK' }, { key: 'profesi', label: 'Profesi' },
    { key: 'jabatan', label: 'Jabatan' }, { key: 'unit', label: 'Unit Tujuan' },
    { key: 'skill', label: 'Skill' }, { key: 'penguji', label: 'Penguji' },
    { key: 'skor', label: 'Total Skor' }, { key: 'standar', label: 'Standar Kelulusan' },
    { key: 'status', label: 'Status' }, { key: 'tanggal', label: 'Tanggal Finalisasi' }
  ];
  return { __export: true, columns, rows: data.rows, title: 'Daftar Hasil Uji Keterampilan' };
}, SA);

ROUTER.get('/api/results', async (ctx) => {
  return await callFn('ts_results_list',
    ['uuid', 'text', 'uuid', 'text', 'text', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optUuid(ctx.query.skill_id), optText(ctx.query.status),
     optText(ctx.query.unit), optText(ctx.query.date_from), optText(ctx.query.date_to),
     optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
}, SAEX);

ROUTER.get('/api/results/:id', async (ctx) => {
  return await callFn('ts_result_detail', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.params.id)]);
}, SAEXPE);

/* ---- Akun ---- */
ROUTER.get('/api/accounts', async (ctx) => {
  return await callFn('ts_accounts_list', ['uuid', 'text', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.role), optText(ctx.query.q), optText(ctx.query.status),
     optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
}, SA);

ROUTER.post('/api/accounts', async (ctx) => {
  return await callFn('ts_account_create', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.put('/api/accounts/:id', async (ctx) => {
  return await callFn('ts_account_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.post('/api/accounts/:id/reset-password', async (ctx) => {
  return await callFn('ts_account_reset_password', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.delete('/api/accounts/:id', async (ctx) => {
  return await callFn('ts_account_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

/* ---- Skill ---- */
ROUTER.get('/api/skills', async (ctx) => {
  return await callFn('ts_skills_list', ['uuid', 'text', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optText(ctx.query.category), optText(ctx.query.active),
     optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
}, SAEX);

ROUTER.post('/api/skills', async (ctx) => {
  return await callFn('ts_skill_create', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.get('/api/skills/:id', async (ctx) => {
  return await callFn('ts_skill_detail', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.params.id)]);
}, SAEX);

ROUTER.put('/api/skills/:id', async (ctx) => {
  return await callFn('ts_skill_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.delete('/api/skills/:id', async (ctx) => {
  return await callFn('ts_skill_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.post('/api/skills/:id/competencies', async (ctx) => {
  return await callFn('ts_skill_component_add', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.put('/api/skill-competencies/:id', async (ctx) => {
  return await callFn('ts_skill_component_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.delete('/api/skill-competencies/:id', async (ctx) => {
  return await callFn('ts_skill_component_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

/* ---- Kompetensi & indikator ---- */
ROUTER.get('/api/competencies', async (ctx) => {
  return await callFn('ts_competencies_list', ['uuid', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 20)]);
}, SAEX);

ROUTER.post('/api/competencies', async (ctx) => {
  return await callFn('ts_competency_create', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.get('/api/competencies/:id', async (ctx) => {
  return await callFn('ts_competency_detail', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.params.id)]);
}, SAEX);

ROUTER.put('/api/competencies/:id', async (ctx) => {
  return await callFn('ts_competency_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.delete('/api/competencies/:id', async (ctx) => {
  return await callFn('ts_competency_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.post('/api/competencies/:id/indicators', async (ctx) => {
  return await callFn('ts_indicator_add', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.put('/api/indicators/:id', async (ctx) => {
  return await callFn('ts_indicator_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.delete('/api/indicators/:id', async (ctx) => {
  return await callFn('ts_indicator_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

/* ---- Ujian (Superadmin) ---- */
ROUTER.get('/api/exams/options', async () => {
  return await callFn('ts_exams_options', ['uuid'], [tsToken()]);
}, SA);

ROUTER.get('/api/exams/assignments', async (ctx) => {
  return await callFn('ts_exams_assignments', ['uuid', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
}, SA);

ROUTER.post('/api/exams/assignments', async (ctx) => {
  return await callFn('ts_exam_assignment_create', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.delete('/api/exams/assignments/:id', async (ctx) => {
  return await callFn('ts_exam_assignment_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.get('/api/exams/schedules', async (ctx) => {
  return await callFn('ts_exams_schedules', ['uuid', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optText(ctx.query.status), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 15)]);
}, SA);

ROUTER.put('/api/exams/schedules/:id', async (ctx) => {
  return await callFn('ts_exam_schedule_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.post('/api/exams/results/:id/authorize-correction', async (ctx) => {
  return await callFn('ts_exam_correction_authorize', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

/* ---- Laporan ---- */
ROUTER.get('/api/reports', async () => {
  return await callFn('ts_reports_meta', ['uuid'], [tsToken()]);
}, SA);

ROUTER.get('/api/reports/view', async (ctx) => {
  return await callFn('ts_report_view', ['uuid', 'text', 'text', 'text'],
    [tsToken(), optText(ctx.query.type), optText(ctx.query.date_from), optText(ctx.query.date_to)]);
}, SA);

ROUTER.get('/api/reports/export', async (ctx) => {
  const data = await callFn('ts_report_export', ['uuid', 'text', 'text', 'text', 'text'],
    [tsToken(), optText(ctx.query.type), (ctx.query.format || 'csv').toLowerCase(),
     optText(ctx.query.date_from), optText(ctx.query.date_to)]);
  return { __export: true, columns: data.columns, rows: data.rows, title: data.title };
}, SA);

/* ---- Audit log ---- */
ROUTER.get('/api/audit-logs/actions', async () => {
  return await callFn('ts_audit_actions', ['uuid'], [tsToken()]);
}, SA);

ROUTER.get('/api/audit-logs', async (ctx) => {
  return await callFn('ts_audit_list',
    ['uuid', 'text', 'text', 'text', 'text', 'text', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.action), optText(ctx.query.role), optText(ctx.query.user_id),
     optText(ctx.query.entity_type), optText(ctx.query.date_from), optText(ctx.query.date_to),
     optText(ctx.query.q), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 20)]);
}, SA);

/* ---- Pengaturan ---- */
ROUTER.get('/api/settings', async () => {
  return await callFn('ts_settings_get', ['uuid'], [tsToken()]);
}, SA);

ROUTER.put('/api/settings', async (ctx) => {
  return await callFn('ts_settings_update', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, SA);

/* ---- Profil Pelamar (baru: Superadmin kelola, Penguji lihat saja) ----------- */
ROUTER.get('/api/applicants/options', async () => {
  return await callFn('ts_applicants_filters', ['uuid'], [tsToken()]);
}, SAEX);

ROUTER.get('/api/applicants', async (ctx) => {
  const data = await callFn('ts_applicants_list', ['uuid', 'text', 'text', 'text', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optText(ctx.query.profession), optText(ctx.query.formation),
     optText(ctx.query.unit), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 12)]);
  await hydrateAvatars(data);
  return data;
}, SAEX);

ROUTER.get('/api/applicants/:id', async (ctx) => {
  const data = await callFn('ts_applicant_get', ['uuid', 'uuid'], [tsToken(), optUuid(ctx.params.id)]);
  await hydrateAvatars(data);
  return data;
}, SAEX);

ROUTER.post('/api/applicants', async (ctx) => {
  return await callFn('ts_applicant_create', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.put('/api/applicants/:id', async (ctx) => {
  return await callFn('ts_applicant_update', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body), null, UA]);
}, SA);

ROUTER.delete('/api/applicants/:id', async (ctx) => {
  return await callFn('ts_applicant_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.post('/api/applicants/:id/photo', async (ctx) => {
  let file = null;
  if (ctx.formData) {
    file = ctx.formData.get('photo');
  }
  if (!file || !file.arrayBuffer) {
    throw tsErr('Berkas foto wajib dipilih (kolom "photo").', 'NO_FILE', 400);
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, buf.subarray(i, Math.min(i + CHUNK, buf.length)));
  }
  const data = await callFn('ts_applicant_photo_upload',
    ['uuid', 'uuid', 'text', 'text', 'text', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), file.name || 'foto',
     file.type || 'image/jpeg', btoa(binary), null, UA]);
  await hydrateAvatars(data);
  return data;
}, SA);

/* Foto pelamar: endpoint blob dengan otorisasi role di dalam database
   (ts_applicant_photo_read menolak akun peserta dan sesi tanpa hak). */
ROUTER.get('/api/applicant-blob/:id', async (ctx) => {
  const ref = ctx.params.id;
  if (!UUID_RE.test(ref || '')) throw tsErr('ID berkas tidak valid.', 'BAD_ID', 400);
  const data = await callFn('ts_applicant_photo_read', ['uuid', 'text'], [tsToken(), ref]);
  return data;
});

/* ---- Impor massal Profil Pelamar (CSV) - khusus Superadmin ---------------- */
/* Pemeriksaan (validasi + deteksi duplikat) - TIDAK menyimpan apa pun. */
ROUTER.post('/api/applicants/import-check', async (ctx) => {
  return await callFn('ts_applicant_import_check', ['uuid', 'jsonb', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), (ctx.query.policy === 'update' ? 'update' : 'skip')]);
}, SA);

/* Eksekusi impor (atomik per baris, laporan lengkap, tercatat di audit). */
ROUTER.post('/api/applicants/import', async (ctx) => {
  return await callFn('ts_applicant_import_apply', ['uuid', 'jsonb', 'text', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), (ctx.query.policy === 'update' ? 'update' : 'skip'), null, UA]);
}, SA);

/* --------------------------- Skill Test Pelamar ----------------------------- */
/* Modul penilaian skill test pelamar (seleksi SDM Kesehatan).
   Satu pelamar dinilai maksimal 3 penguji secara INDEPENDEN; penyimpanan,
   kalkulasi rata-rata, dan status dihitung di dalam database. */
ROUTER.get('/api/skilltest/types', async () => {
  return await callFn('ts_skilltest_types_list', ['uuid'], [tsToken()]);
}, SAEX);

ROUTER.post('/api/skilltest/types', async (ctx) => {
  return await callFn('ts_skilltest_type_save', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), null, UA]);
}, SA);

ROUTER.get('/api/skilltest/components', async (ctx) => {
  return await callFn('ts_skilltest_components_list', ['uuid', 'uuid'],
    [tsToken(), optUuid(ctx.query.test_type_id)]);
}, SAEX);

ROUTER.post('/api/skilltest/components', async (ctx) => {
  return await callFn('ts_skilltest_component_save', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), null, UA]);
}, SA);

ROUTER.delete('/api/skilltest/components/:id', async (ctx) => {
  return await callFn('ts_skilltest_component_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.get('/api/skilltest/rekap', async (ctx) => {
  const data = await callFn('ts_skilltest_rekap', ['uuid', 'text', 'uuid', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optUuid(ctx.query.test_type_id), optText(ctx.query.status),
     optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
  await hydrateAvatars(data);
  return data;
}, SAEX);

ROUTER.get('/api/skilltest/rekap/export', async (ctx) => {
  const data = await callFn('ts_skilltest_rekap', ['uuid', 'text', 'uuid', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optUuid(ctx.query.test_type_id), optText(ctx.query.status),
     1, 5000]);
  const columns = [
    { key: 'applicant_name', label: 'Nama Pelamar' },
    { key: 'registration_number', label: 'No. Registrasi' },
    { key: 'formation_name', label: 'Formasi' },
    { key: 'placement_unit', label: 'Unit Penempatan' },
    { key: 'type_name', label: 'Jenis Skill Test' },
    { key: 'assigned_count', label: 'Penguji Ditugaskan' },
    { key: 'finalized_count', label: 'Penguji Finalisasi' },
    { key: 'examiners_txt', label: 'Nilai Penguji (Nama=Nilai)' },
    { key: 'total_of_finalized', label: 'Total Nilai Seluruh Penguji' },
    { key: 'average_score', label: 'Nilai Rata-Rata' },
    { key: 'average_label', label: 'Status Rata-Rata' },
    { key: 'status_label', label: 'Status Penilaian' },
    { key: 'outcome_label', label: 'Hasil Akhir' },
    { key: 'schedule_txt', label: 'Pelaksanaan (WITA)' }
  ];
  const rows = (data.data || []).map(r => ({
    applicant_name: r.applicant_name,
    registration_number: r.registration_number || '',
    formation_name: r.formation_name || '',
    placement_unit: r.placement_unit || '',
    type_name: r.type_name,
    assigned_count: r.assigned_count,
    finalized_count: r.finalized_count,
    examiners_txt: (r.examiners || []).map(e => (e.examiner_name || '?') + '=' + (e.total_score === null || e.total_score === undefined ? '-' : e.total_score)).join('; '),
    total_of_finalized: r.total_of_finalized,
    average_score: r.average_score === null || r.average_score === undefined ? '-' : r.average_score,
    average_label: r.average_is_final ? 'FINAL' : (r.average_score === null ? '-' : 'SEMENTARA'),
    status_label: (SKILLTEST_STATUS_LABEL[r.status] || r.status),
    outcome_label: r.final_outcome === 'kompeten' ? 'KOMPETEN' : r.final_outcome === 'belum_kompeten' ? 'BELUM KOMPETEN' : '',
    schedule_txt: r.schedule ? (r.schedule.scheduled_date || '') + ' ' + (r.schedule.start_time || '') + (r.schedule.location ? ' | ' + r.schedule.location : '') : '-'
  }));
  return { __export: true, columns, rows, title: 'Rekapitulasi Skill Test Pelamar' };
}, SA);

ROUTER.get('/api/skilltest/my-assignments', async (ctx) => {
  const data = await callFn('ts_skilltest_my_assignments', ['uuid', 'text', 'int', 'int'],
    [tsToken(), optText(ctx.query.q), optInt(ctx.query.page, 1), optInt(ctx.query.per_page, 10)]);
  await hydrateAvatars(data);
  return data;
}, EX);

ROUTER.get('/api/skilltest/sheet', async (ctx) => {
  const data = await callFn('ts_skilltest_sheet_get', ['uuid', 'uuid'],
    [tsToken(), optUuid(ctx.query.assignment_id)]);
  await hydrateAvatars(data);
  return data;
}, SAEX);

/* Simpan lembar penguji: body.finalize = true berarti finalisasi (atomik di DB). */
ROUTER.put('/api/skilltest/sheet/:assignment_id', async (ctx) => {
  const finalize = !!(ctx.body && ctx.body.finalize);
  return await callFn('ts_skilltest_sheet_save', ['uuid', 'uuid', 'jsonb', 'boolean', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.assignment_id), JSON.stringify(ctx.body || {}), finalize, null, UA]);
}, EX);

ROUTER.post('/api/skilltest/schedules', async (ctx) => {
  return await callFn('ts_skilltest_schedule_save', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), null, UA]);
}, SA);

ROUTER.post('/api/skilltest/assignments', async (ctx) => {
  return await callFn('ts_skilltest_assign_create', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), null, UA]);
}, SA);

ROUTER.delete('/api/skilltest/assignments/:id', async (ctx) => {
  return await callFn('ts_skilltest_assign_delete', ['uuid', 'uuid', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), null, UA]);
}, SA);

ROUTER.post('/api/skilltest/scores/:id/authorize-correction', async (ctx) => {
  return await callFn('ts_skilltest_correction_authorize', ['uuid', 'uuid', 'jsonb', 'text', 'text'],
    [tsToken(), optUuid(ctx.params.id), JSON.stringify(ctx.body || {}), null, UA]);
}, SA);

ROUTER.post('/api/skilltest/force-final', async (ctx) => {
  return await callFn('ts_skilltest_force_final', ['uuid', 'jsonb', 'text', 'text'],
    [tsToken(), JSON.stringify(ctx.body || {}), null, UA]);
}, SA);

ROUTER.get('/api/skilltest/pdf-data', async (ctx) => {
  return await callFn('ts_skilltest_pdf_data', ['uuid', 'uuid'],
    [tsToken(), optUuid(ctx.query.assignment_id)]);
}, SAEX);

/* ------------------------------ Dispatch ----------------------------------- */
async function dispatch(method, urlPath, body, formData) {
  const u = new URL(urlPath, 'https://internal');
  let pathName = u.pathname.replace(/\/+$/, '') || '/';
  // script.js memanggil api('POST', '/auth/login') - normalisasi ke /api/...
  if (!/^\/api(\/|$)/.test(pathName)) pathName = '/api' + pathName;
  const m = ROUTER.match(method, pathName);
  if (!m) throw tsErr('Endpoint tidak ditemukan.', 'NOT_FOUND', 404);

  // Sesi pengguna aktif disimpan script.js pada konstanta global S
  // (jangan mendeklarasikan variabel bernama S di sini - akan menyalin).
  let user = null;
  try {
    if (typeof S !== 'undefined' && S && S.user) user = S.user;
  } catch (_) { user = null; }
  if (!m.opts.public) {
    if (!tsToken()) throw tsErr('Sesi tidak valid. Silakan login kembali.', 'UNAUTHENTICATED', 401);
    const allowedPaths = ['/api/auth/me', '/api/auth/change-password', '/api/auth/logout'];
    if (user && user.must_change_password && !allowedPaths.includes(pathName)) {
      throw tsErr('Anda wajib mengganti kata sandi terlebih dahulu.', 'MUST_CHANGE_PASSWORD', 403);
    }
    if (m.opts.roles && m.opts.roles.length) {
      if (!user || !m.opts.roles.includes(user.role)) {
        throw tsErr('Anda tidak memiliki hak akses untuk aksi ini.', 'ACCESS_DENIED', 403);
      }
    }
  }
  const ctx = {
    method,
    path: pathName,
    params: m.params,
    query: Object.fromEntries(u.searchParams),
    body: body || {},
    formData: formData || null,
    user: user
  };
  return await m.handler(ctx);
}

/** Menghasilkan berkas unduhan (CSV/XLSX) dari hasil endpoint ekspor */
async function exportToFile(path, fallbackName) {
  const u = new URL(path, 'https://internal');
  const format = (u.searchParams.get('format') || 'csv').toLowerCase();
  let pathName = u.pathname.replace(/\/+$/, '') || '/';
  if (!/^\/api(\/|$)/.test(pathName)) pathName = '/api' + pathName;
  const m = ROUTER.match('GET', pathName);
  if (!m) throw tsErr('Endpoint tidak ditemukan.', 'NOT_FOUND', 404);
  const ctx = {
    method: 'GET',
    path: u.pathname,
    params: m.params,
    query: Object.fromEntries(u.searchParams),
    body: {},
    formData: null,
    user: (typeof S !== 'undefined' && S.user) || null
  };
  let out;
  try { out = await m.handler(ctx); }
  catch (err) { throw (err && err.status !== undefined) ? err : mapDbError(err); }
  if (!out || !out.__export) throw tsErr('Ekspor tidak tersedia.', 'EXPORT_ERROR', 500);
  const stamp = dateStamp();
  if (format === 'xlsx') {
    const arr = buildXLSX(out.title, out.columns, out.rows);
    triggerDownload(new Blob([arr], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }), (fallbackName || 'ekspor').replace(/\.[a-z]+$/i, '') + '-' + stamp + '.xlsx');
    return;
  }
  triggerDownload(new Blob([toCSV(out.columns, out.rows)], { type: 'text/csv; charset=utf-8' }),
    (fallbackName || 'ekspor').replace(/\.[a-z]+$/i, '') + '-' + stamp + '.csv');
}

/* --------------------------- API publik untuk script.js -------------------- */
async function api(method, path, body) {
  const isForm = body instanceof FormData;
  const data = await dispatch(method, path, isForm ? null : body, isForm ? body : null);
  if (data && typeof data === 'object') {
    await hydrateAvatars(data);
  }
  return data;
}

async function downloadFile(path, fallbackName) {
  await exportToFile(path, fallbackName);
}

window.TS_API = { api, downloadFile, netError, dispatch };
