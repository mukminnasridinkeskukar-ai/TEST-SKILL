/* ==========================================================================
   TEST-SKILL - Aplikasi Frontend (Vanilla JS)
   Dinas Kesehatan Kabupaten Kutai Kartanegara
   --------------------------------------------------------------------------
   Arsitektur: GitHub Pages (hosting statis) + Neon PostgreSQL (backend).
   Seluruh panggilan "API" diteruskan ke assets/assets/js/app-api.js, yang memanggil
   fungsi backend (api/db/backend.sql) di Neon melalui assets/js/neon-client.mjs.
   Konfigurasi koneksi database berada di assets/js/config.js.
   ========================================================================== */

'use strict';

/* ------------------------------- State global ----------------------------- */
const S = { user: null, booted: false };
const chartsReg = {};

/* ------------------------------- Konstanta -------------------------------- */
const ROLE_LABEL = { peserta: 'Peserta', penguji: 'Penguji', superadmin: 'Superadmin' };

const STATUS_META = {
  belum_diuji:      { label: 'Belum Diuji',     cls: 'badge-gray' },
  sedang_diuji:     { label: 'Sedang Diuji',    cls: 'badge-blue' },
  selesai:          { label: 'Selesai',         cls: 'badge-green' },
  perlu_uji_ulang:  { label: 'Perlu Uji Ulang', cls: 'badge-red' },
  kompeten:         { label: 'Kompeten',        cls: 'badge-green' },
  belum_kompeten:   { label: 'Belum Kompeten',  cls: 'badge-red' },
  terjadwal:        { label: 'Terjadwal',       cls: 'badge-blue' },
  berlangsung:      { label: 'Berlangsung',     cls: 'badge-amber' },
  dibatalkan:       { label: 'Dibatalkan',      cls: 'badge-gray' },
  aktif:            { label: 'Aktif',           cls: 'badge-green' },
  nonaktif:         { label: 'Nonaktif',        cls: 'badge-gray' }
};

/* ------------------------------- Ikon SVG --------------------------------- */
const ICON = {
  dashboard: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  user: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  users: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  clipboard: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h6"/></svg>',
  book: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  award: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/></svg>',
  chart: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V10M18 20V4M6 20v-4"/></svg>',
  report: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg>',
  shield: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  printer: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  camera: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  logout: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
  alert: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  checkCircle: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
  building: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 9h.01M9 12h.01M9 15h.01M12 9h.01M12 12h.01M12 15h.01M15 9h.01M15 12h.01M15 15h.01"/></svg>',
  list: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  key: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>'
};

function icon(name, size) {
  let svg = ICON[name] || ICON.info;
  if (size) svg = svg.replace(/width="(\d+)"/, 'width="' + size + '"').replace(/height="(\d+)"/, 'height="' + size + '"');
  return svg;
}

/* ------------------------------- Helper dasar ------------------------------ */
function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const qs = sel => document.querySelector(sel);
function val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }
function setVal(id, v) { const el = document.getElementById(id); if (el) el.value = v === null || v === undefined ? '' : v; }
function debounce(fn, ms) { let t; return function () { clearTimeout(t); const a = arguments, self = this; t = setTimeout(() => fn.apply(self, a), ms); }; }

function fmtD(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtDT(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' +
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}
function fmtNum(n, dec) {
  if (n === null || n === undefined || isNaN(Number(n))) return '-';
  return Number(n).toLocaleString('id-ID', { maximumFractionDigits: dec === undefined ? 2 : dec });
}
function dateInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function badge(status) {
  const m = STATUS_META[status] || { label: status || '-', cls: 'badge-gray' };
  return '<span class="badge ' + m.cls + '">' + esc(m.label) + '</span>';
}

function initials(name) {
  const words = String(name || '?').trim().split(/\s+/);
  return words.slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('') || '?';
}

function avatarHtml(url, name, cls) {
  const c = cls || '';
  if (url) {
    // URL sudah berbentuk data: (hasil hydrasi avatar) atau http(s).
    return '<span class="avatar ' + c + '"><img src="' + esc(url) + '" alt="Avatar ' + esc(name || '') + '" onerror="this.remove()"></span>';
  }
  return '<span class="avatar ' + c + '">' + esc(initials(name)) + '</span>';
}

/* --------------------------------- API ------------------------------------
   api(), downloadFile(), dan netError() didefinisikan pada assets/js/app-api.js
   (dispatcher ke backend Neon). Di sini cukup dipakai. */

/* --------------------------------- Toast ---------------------------------- */
function toast(msg, type) {
  const root = qs('#toast-root');
  const div = document.createElement('div');
  div.className = 'toast ' + (type || 'info');
  const ic = type === 'success' ? 'checkCircle' : (type === 'error' || type === 'warn') ? 'alert' : 'info';
  div.innerHTML = '<span class="t-ico">' + icon(ic) + '</span><span>' + esc(msg) + '</span>';
  root.appendChild(div);
  setTimeout(() => { div.style.opacity = '0'; div.style.transition = 'opacity .3s'; setTimeout(() => div.remove(), 320); }, 3800);
}

/* --------------------------------- Modal ---------------------------------- */
function closeModal() {
  const root = qs('#modal-root');
  root.innerHTML = '';
  document.removeEventListener('keydown', escListener);
}
function escListener(e) { if (e.key === 'Escape') closeModal(); }

function openModal(opts) {
  const root = qs('#modal-root');
  root.innerHTML =
    '<div class="overlay" id="modal-overlay">' +
      '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><h3>' + esc(opts.title || '') + '</h3>' +
          '<button type="button" class="modal-close" id="modal-x" aria-label="Tutup">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="modal-body" id="modal-body">' + (opts.body || '') + '</div>' +
        (opts.footer ? '<div class="modal-foot" id="modal-foot">' + opts.footer + '</div>' : '') +
      '</div>' +
    '</div>';
  qs('#modal-x').addEventListener('click', closeModal);
  const overlay = qs('#modal-overlay');
  overlay.addEventListener('click', e => { if (e.target === overlay && !opts.noDismiss) closeModal(); });
  document.addEventListener('keydown', escListener);
  if (opts.onOpen) opts.onOpen();
}

function askConfirm(title, message, confirmLabel, danger) {
  return new Promise(resolve => {
    openModal({
      title,
      body: '<p style="font-size:14px;color:var(--text-2)">' + esc(message) + '</p>',
      footer:
        '<button type="button" class="btn btn-outline" id="cf-no">Batal</button>' +
        '<button type="button" class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" id="cf-yes">' + esc(confirmLabel || 'Ya, Lanjutkan') + '</button>',
      onOpen() {
        qs('#cf-no').addEventListener('click', () => { closeModal(); resolve(false); });
        qs('#cf-yes').addEventListener('click', () => { closeModal(); resolve(true); });
      }
    });
  });
}

/* --------------------------- State tampilan -------------------------------- */
function loadingBlock(n) {
  let h = '';
  for (let i = 0; i < (n || 4); i++) h += '<div class="skeleton" style="width:' + (55 + Math.floor(Math.random() * 40)) + '%"></div>';
  return '<div class="state" style="border:none;background:transparent">' + h + '</div>';
}
function emptyBlock(msg, sub) {
  return '<div class="state"><div class="ico">' + icon('info', 34) + '</div>' +
    '<div class="msg">' + esc(msg || 'Belum ada data') + '</div>' +
    (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
}
function errorBlock(msg) {
  return '<div class="state"><div class="ico">' + icon('alert', 34) + '</div>' +
    '<div class="msg">Terjadi kesalahan</div><div class="sub">' + esc(msg || 'Coba muat ulang halaman.') + '</div></div>';
}

function renderView(title, html) {
  const view = qs('#view');
  if (!view) return;
  view.innerHTML = html;
  view.scrollTop = 0;
  window.scrollTo(0, 0);
  const t = qs('#topbar-title');
  if (t) t.textContent = title;
}

/* ------------------------------ Pagination -------------------------------- */
function renderPager(containerId, page, perPage, total, goFn) {
  const c = document.getElementById(containerId);
  if (!c) return;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  let btns = '';
  const add = (p, label, disabled, active) => {
    btns += '<button type="button" data-p="' + p + '"' + (disabled ? ' disabled' : '') + (active ? ' class="active"' : '') + '>' + label + '</button>';
  };
  add(page - 1, '&laquo;', page <= 1, false);
  const window = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) window.push(i);
  }
  let last = 0;
  for (const p of window) {
    if (p - last > 1) btns += '<span style="color:var(--muted);align-self:center">...</span>';
    add(p, String(p), false, p === page);
    last = p;
  }
  add(page + 1, '&raquo;', page >= pages, false);
  c.innerHTML =
    '<span class="table-info">Menampilkan ' + from + '-' + to + ' dari ' + total + ' data</span>' +
    '<div class="pager">' + btns + '</div>';
  c.querySelectorAll('.pager button[data-p]').forEach(b => {
    b.addEventListener('click', () => { const p = parseInt(b.dataset.p, 10); if (!isNaN(p)) goFn(p); });
  });
}

/* --------------------------------- Charts --------------------------------- */
function destroyCharts() {
  for (const k of Object.keys(chartsReg)) {
    try { chartsReg[k].destroy(); } catch (_) { /* abaikan */ }
    delete chartsReg[k];
  }
}
function makeChart(canvasId, config) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  if (!window.Chart) {
    el.closest('.chart-box').innerHTML = '<div class="chart-fallback">Grafik tidak dapat dimuat (pustaka Chart.js tidak terjangkau). Data tetap tersedia pada tabel dan ekspor.</div>';
    return;
  }
  chartsReg[canvasId] = new window.Chart(el.getContext('2d'), config);
}
const CHART_COLORS = ['#0D9488', '#19376D', '#2563EB', '#F59E0B', '#DC2626', '#7C3AED', '#059669', '#DB2777', '#0891B2', '#65A30D'];

/* --------------------------- Ekspor (Superadmin) ---------------------------
   downloadFile() didefinisikan pada assets/js/app-api.js: berkas CSV/XLSX dibangun
   langsung di peramban dari data yang dikembalikan fungsi ekspor Neon. */

function printTable(title, subtitle, columns, rows) {
  const w = window.open('', '_blank');
  if (!w) { toast('Jendela cetak terblokir peramban. Izinkan pop-up untuk mencetak.', 'warn'); return; }
  const head = columns.map(c => '<th>' + esc(c.label) + '</th>').join('');
  const body = rows.map(r => '<tr>' + columns.map(c => '<td>' + esc(r[c.key] === null || r[c.key] === undefined ? '-' : r[c.key]) + '</td>').join('') + '</tr>').join('');
  w.document.write(
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' +
    'body{font-family:system-ui,Arial,sans-serif;color:#1B2A41;margin:28px}' +
    '.hdr{text-align:center;border-bottom:3px double #0B2447;padding-bottom:12px;margin-bottom:18px}' +
    '.hdr h1{font-size:18px;margin:0;color:#0B2447}.hdr p{margin:4px 0 0;font-size:12.5px;color:#5B6B82}' +
    'h2{font-size:15px;margin:14px 0 10px;color:#0B2447}' +
    '.sub{font-size:12px;color:#5B6B82;margin-bottom:12px}' +
    'table{width:100%;border-collapse:collapse;font-size:11.5px}' +
    'th{background:#0B2447;color:#fff;padding:7px 8px;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.5px}' +
    'td{padding:6px 8px;border-bottom:1px solid #D9E2EC}' +
    'tr:nth-child(even) td{background:#F6F9FC}' +
    '.ft{margin-top:22px;font-size:11px;color:#5B6B82;display:flex;justify-content:space-between}' +
    '@media print{.no-print{display:none}}' +
    '</style></head><body>' +
    '<div class="hdr"><h1>DINAS KESEHATAN KABUPATEN KUTAI KARTANEGARA</h1>' +
    '<p>Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan - TEST-SKILL</p></div>' +
    '<h2>' + esc(title) + '</h2>' +
    (subtitle ? '<div class="sub">' + esc(subtitle) + '</div>' : '') +
    '<table><thead><tr>' + head + '</tr></thead><tbody>' + (body || '<tr><td colspan="' + columns.length + '">Tidak ada data</td></tr>') + '</tbody></table>' +
    '<div class="ft"><span>Dicetak: ' + new Date().toLocaleString('id-ID') + '</span><span>Dokumen ini dihasilkan otomatis oleh TEST-SKILL</span></div>' +
    '<script>window.onload=function(){setTimeout(function(){window.print()},250)}<\/script>' +
    '</body></html>'
  );
  w.document.close();
}

/* ==========================================================================
   AUTENTIKASI
   ========================================================================== */
function showLogin() {
  qs('#splash').classList.add('hidden');
  qs('#app').classList.add('hidden');
  qs('#app').innerHTML = '';
  qs('#login-screen').classList.remove('hidden');
  destroyCharts();
}

function showApp() {
  qs('#login-screen').classList.add('hidden');
  qs('#app').classList.remove('hidden');
  buildShell();
  if (!location.hash || location.hash === '#/') location.hash = '#/dashboard';
  renderRoute();
}

async function doLogin(e) {
  e.preventDefault();
  const errBox = qs('#login-error');
  errBox.classList.add('hidden');
  const btn = qs('#login-submit');
  btn.disabled = true;
  btn.textContent = 'Memproses...';
  try {
    const data = await api('POST', '/auth/login', {
      username: val('login-username'),
      password: qs('#login-password').value
    });
    S.user = data.user;
    toast('Selamat datang, ' + data.user.full_name + '!', 'success');
    if (data.must_change_password) {
      showForceChangePassword();
    } else {
      showApp();
    }
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
}

function showForceChangePassword() {
  qs('#login-screen').classList.add('hidden');
  qs('#app').classList.remove('hidden');
  buildShell();
  renderView('Ganti Kata Sandi',
    '<div class="card" style="max-width:560px;margin:40px auto">' +
      '<div class="banner warn">' + icon('alert') + '<div><b>Wajib ganti kata sandi.</b> ' +
      'Untuk keamanan, Anda harus mengganti kata sandi sementara sebelum dapat menggunakan aplikasi.</div></div>' +
      '<div class="card-title">Ganti Kata Sandi</div>' +
      '<div class="field"><label>Kata Sandi Lama / Sementara <span class="req">*</span></label>' +
        '<input type="password" id="cp-old" autocomplete="current-password"></div>' +
      '<div class="field"><label>Kata Sandi Baru <span class="req">*</span></label>' +
        '<input type="password" id="cp-new" autocomplete="new-password">' +
        '<div class="form-hint">Minimal 8 karakter, memuat huruf besar, huruf kecil, angka, dan simbol.</div></div>' +
      '<div class="field"><label>Konfirmasi Kata Sandi Baru <span class="req">*</span></label>' +
        '<input type="password" id="cp-confirm" autocomplete="new-password"></div>' +
      '<div id="cp-error" class="form-alert hidden"></div>' +
      '<button type="button" class="btn btn-primary btn-block" id="cp-save">Simpan Kata Sandi Baru</button>' +
    '</div>');
  qs('#cp-save').addEventListener('click', async () => {
    const errBox = qs('#cp-error');
    errBox.classList.add('hidden');
    const oldP = qs('#cp-old').value, newP = qs('#cp-new').value, conf = qs('#cp-confirm').value;
    if (!oldP || !newP || !conf) { errBox.textContent = 'Semua kolom wajib diisi.'; errBox.classList.remove('hidden'); return; }
    if (newP !== conf) { errBox.textContent = 'Konfirmasi kata sandi tidak sama.'; errBox.classList.remove('hidden'); return; }
    try {
      await api('POST', '/auth/change-password', { current_password: oldP, new_password: newP });
      toast('Kata sandi berhasil diganti.', 'success');
      showApp();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });
}

async function doLogout() {
  const ok = await askConfirm('Keluar Aplikasi', 'Anda yakin ingin keluar dari TEST-SKILL?', 'Ya, Keluar', true);
  if (!ok) return;
  try { await api('POST', '/auth/logout'); } catch (_) { /* abaikan */ }
  S.user = null;
  location.hash = '';
  showLogin();
  toast('Anda telah keluar.', 'info');
}

/* ==========================================================================
   KERANGKA APLIKASI (sidebar + topbar) & ROUTER
   ========================================================================== */
const MENUS = {
  peserta: [
    { hash: '#/dashboard', label: 'Dashboard', ico: 'dashboard', title: 'Dashboard Peserta' },
    { hash: '#/biodata', label: 'Biodata Saya', ico: 'user', title: 'Biodata Saya' },
    { hash: '#/skill-saya', label: 'Daftar Skill', ico: 'list', title: 'Daftar Skill' },
    { hash: '#/hasil-ujian', label: 'Hasil Ujian', ico: 'award', title: 'Hasil Ujian' }
  ],
  penguji: [
    { hash: '#/dashboard', label: 'Dashboard', ico: 'dashboard', title: 'Dashboard Penguji' },
    { hash: '#/peserta-uji', label: 'Peserta Uji', ico: 'users', title: 'Peserta Uji' },
    { hash: '#/profil-pelamar', label: 'Profil Pelamar', ico: 'user', title: 'Profil Pelamar' },
    { hash: '#/skilltest', label: 'Skill Test Pelamar', ico: 'clipboard', title: 'Penilaian Skill Test Pelamar' },
    { hash: '#/penetapan', label: 'Penetapan Skill', ico: 'clipboard', title: 'Penetapan Skill & Jadwal' },
    { hash: '#/kompetensi', label: 'Daftar Kompetensi', ico: 'book', title: 'Daftar Kompetensi' },
    { hash: '#/penilaian', label: 'Penilaian', ico: 'edit', title: 'Pelaksanaan Penilaian' },
    { hash: '#/hasil-uji', label: 'Hasil Uji', ico: 'award', title: 'Hasil Uji Peserta' }
  ],
  superadmin: [
    { hash: '#/dashboard', label: 'Dashboard', ico: 'dashboard', title: 'Dashboard Eksekutif' },
    { hash: '#/akun', label: 'Manajemen Akun', ico: 'users', title: 'Manajemen Akun' },
    { hash: '#/profil-pelamar', label: 'Profil Pelamar', ico: 'user', title: 'Profil Pelamar' },
    { hash: '#/skilltest-sa', label: 'Skill Test Pelamar', ico: 'award', title: 'Skill Test Pelamar (Seleksi)' },
    { hash: '#/master-skill', label: 'Master Data Skill', ico: 'list', title: 'Master Data Skill' },
    { hash: '#/master-kompetensi', label: 'Master Kompetensi', ico: 'book', title: 'Master Data Kompetensi' },
    { hash: '#/ujian', label: 'Manajemen Ujian', ico: 'calendar', title: 'Manajemen Ujian' },
    { hash: '#/hasil', label: 'Manajemen Hasil', ico: 'award', title: 'Manajemen Hasil Ujian' },
    { hash: '#/laporan', label: 'Laporan & Rekapitulasi', ico: 'report', title: 'Laporan & Rekapitulasi' },
    { hash: '#/audit', label: 'Audit Log', ico: 'shield', title: 'Audit Log' },
    { hash: '#/pengaturan', label: 'Pengaturan Sistem', ico: 'gear', title: 'Pengaturan Sistem' }
  ]
};

const ROUTES = {
  'dashboard':          { title: 'Dashboard', view: () => vDashboard(), roles: ['peserta', 'penguji', 'superadmin'] },
  'biodata':            { title: 'Biodata Saya', view: () => vBiodata(), roles: ['peserta'] },
  'skill-saya':         { title: 'Daftar Skill', view: () => vDaftarSkill(), roles: ['peserta'] },
  'hasil-ujian':        { title: 'Hasil Ujian', view: () => vHasilUjianPeserta(), roles: ['peserta'] },
  'peserta-uji':        { title: 'Peserta Uji', view: () => vPesertaUji(), roles: ['penguji'] },
  'peserta-uji-detail': { title: 'Detail Peserta', view: id => vPesertaDetail(id), roles: ['penguji'], param: true },
  'penetapan':          { title: 'Penetapan Skill', view: () => vPenetapan(), roles: ['penguji'] },
  'kompetensi':         { title: 'Daftar Kompetensi', view: () => vKompetensi(), roles: ['penguji'] },
  'penilaian':          { title: 'Pelaksanaan Penilaian', view: id => id ? vPenilaianEksekusi(id) : vPenilaian(), roles: ['penguji'], param: true },
  'hasil-uji':          { title: 'Hasil Uji Peserta', view: () => vHasilUjiPenguji(), roles: ['penguji'] },
  'akun':               { title: 'Manajemen Akun', view: () => vAkun(), roles: ['superadmin'] },
  'master-skill':       { title: 'Master Data Skill', view: () => vMasterSkill(), roles: ['superadmin'] },
  'master-kompetensi':  { title: 'Master Data Kompetensi', view: () => vMasterKompetensi(), roles: ['superadmin'] },
  'ujian':              { title: 'Manajemen Ujian', view: () => vManajemenUjian(), roles: ['superadmin'] },
  'hasil':              { title: 'Manajemen Hasil Ujian', view: () => vManajemenHasil(), roles: ['superadmin'] },
  'laporan':            { title: 'Laporan & Rekapitulasi', view: type => type ? vLaporanDetail(type) : vLaporan(), roles: ['superadmin'], param: true },
  'audit':              { title: 'Audit Log', view: () => vAuditLog(), roles: ['superadmin'] },
  'pengaturan':         { title: 'Pengaturan Sistem', view: () => vPengaturan(), roles: ['superadmin'] },
  'profil-pelamar':     { title: 'Profil Pelamar', view: () => vProfilPelamar(), roles: ['superadmin', 'penguji'] },
  'skilltest':          { title: 'Skill Test Pelamar', view: () => vSkilltestPenguji(), roles: ['penguji'] },
  'skilltest-lembar':   { title: 'Lembar Penilaian Skill Test', view: id => vSkilltestSheet(id), roles: ['penguji'], param: true },
  'skilltest-sa':       { title: 'Skill Test Pelamar (Seleksi)', view: () => vSkilltestSA(), roles: ['superadmin'] }
};

function buildShell() {
  const role = S.user.role;
  const menus = MENUS[role] || [];
  const navHtml = menus.map(m =>
    '<a class="nav-item" data-hash="' + m.hash + '" href="' + m.hash + '">' + icon(m.ico) + '<span>' + esc(m.label) + '</span></a>'
  ).join('');
  const roleTag = role === 'peserta' ? 'Peserta Uji Keterampilan' : role === 'penguji' ? 'Penguji' : 'Superadmin';
  const avatar = role === 'peserta' && S.user.avatar_url ? avatarHtml(S.user.avatar_url, S.user.full_name) : '<span class="avatar">' + esc(initials(S.user.full_name)) + '</span>';

  qs('#app').innerHTML =
    '<div class="app-shell">' +
      '<aside class="sidebar" id="sidebar">' +
        '<div class="sidebar-brand">' +
          '<span class="logo"><svg viewBox="0 0 64 64" width="30" height="30"><rect x="6" y="6" width="52" height="52" rx="14" fill="#0B2447"/><path d="M32 14v36M14 32h36" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round"/></svg></span>' +
          '<div><div class="name">TEST-SKILL</div><div class="role-tag">' + esc(roleTag) + '</div></div>' +
        '</div>' +
        '<nav class="sidebar-nav">' + navHtml + '</nav>' +
        '<div class="sidebar-foot">Dinas Kesehatan<br>Kabupaten Kutai Kartanegara</div>' +
      '</aside>' +
      '<div class="main-area">' +
        '<header class="topbar">' +
          '<button type="button" class="hamburger" id="btn-burger" aria-label="Buka menu">' + icon('menu') + '</button>' +
          '<div class="topbar-title" id="topbar-title"></div>' +
          '<div class="topbar-user">' +
            '<div class="user-chip">' + avatar +
              '<div class="user-meta"><div class="name">' + esc(S.user.full_name) + '</div><div class="role">' + esc(ROLE_LABEL[role] || role) + '</div></div>' +
            '</div>' +
            '<button type="button" class="logout-btn" id="btn-logout">' + icon('logout') + '<span>Keluar</span></button>' +
          '</div>' +
        '</header>' +
        '<main class="view" id="view"></main>' +
      '</div>' +
    '</div>';

  qs('#btn-logout').addEventListener('click', doLogout);
  qs('#btn-burger').addEventListener('click', () => {
    const sb = qs('#sidebar');
    sb.classList.toggle('open');
    if (sb.classList.contains('open')) {
      const ov = document.createElement('div');
      ov.className = 'sidebar-overlay';
      ov.addEventListener('click', () => { sb.classList.remove('open'); ov.remove(); });
      document.body.appendChild(ov);
    }
  });
  qs('#sidebar').addEventListener('click', e => {
    const a = e.target.closest('.nav-item');
    if (!a) return;
    qs('#sidebar').classList.remove('open');
    const ov = document.querySelector('.sidebar-overlay');
    if (ov) ov.remove();
  });
}

function renderRoute() {
  if (!S.user) { showLogin(); return; }
  destroyCharts();
  const raw = (location.hash || '#/dashboard').replace(/^#\//, '');
  const seg = raw.split('/');
  let def = ROUTES[seg[0]];
  if (!def) { location.hash = '#/dashboard'; return; }
  if (def.roles && !def.roles.includes(S.user.role)) {
    toast('Anda tidak memiliki hak akses ke halaman tersebut.', 'error');
    location.hash = '#/dashboard';
    return;
  }
  const param = def.param && seg.length > 1 ? seg[1] : undefined;
  // Penanda aktif pada menu
  document.querySelectorAll('.nav-item').forEach(a => {
    const h = a.dataset.hash || '';
    const key = h.replace(/^#\//, '');
    const highlightExtra = (key === 'peserta-uji' && seg[0] === 'peserta-uji-detail') ||
    (key === 'skilltest' && seg[0] === 'skilltest-lembar');
  a.classList.toggle('active', key === seg[0] || highlightExtra);
  });
  try {
    def.view(param);
  } catch (err) {
    console.error(err);
    renderView(def.title || 'Halaman', errorBlock(err.message));
  }
}

window.addEventListener('hashchange', renderRoute);

/* ==========================================================================
   DASHBOARD (per peran)
   ========================================================================== */
async function vDashboard() {
  if (S.user.role === 'peserta') return vPesertaDashboard();
  if (S.user.role === 'penguji') return vPengujiDashboard();
  return vAdminDashboard();
}

/* ==========================================================================
   HALAMAN PESERTA
   ========================================================================== */
async function vPesertaDashboard() {
  renderView('Dashboard Peserta', loadingBlock(6));
  try {
    const d = await api('GET', '/participants/me/dashboard');
    const p = d.profile;
    const stat = d.skills;
    const sum = d.summary || {};
    const completenessHtml =
      '<div class="stat-card"><div class="ico">' + icon('clipboard') + '</div>' +
      '<div class="val">' + d.completeness + '%</div><div class="lbl">Kelengkapan Biodata</div>' +
      '<div class="progress" style="margin-top:8px"><span style="width:' + d.completeness + '%"></span></div></div>';

    const nextHtml = d.next_schedule
      ? '<div class="banner info">' + icon('calendar') + '<div><b>Jadwal terdekat:</b> ' + esc(d.next_schedule.skill_name) +
        ' - ' + fmtD(d.next_schedule.scheduled_date) +
        (d.next_schedule.scheduled_time ? ' pukul ' + esc(d.next_schedule.scheduled_time.slice(0, 5)) : '') +
        (d.next_schedule.location ? ', ' + esc(d.next_schedule.location) : '') +
        ' (Penguji: ' + esc(d.next_schedule.examiner_name || '-') + ')</div></div>'
      : '<div class="banner info">' + icon('calendar') + '<div>Belum ada jadwal ujian terdekat.</div></div>';

    const recentRows = (d.recent_results || []).map(r =>
      '<tr><td>' + esc(r.skill_name) + '</td><td class="num">' + fmtNum(r.total_score) + '</td>' +
      '<td>' + badge(r.final_status) + '</td><td>' + fmtD(r.finalized_at) + '</td></tr>'
    ).join('');

    renderView('Dashboard Peserta',
      '<div class="page-head"><div><h2>Selamat Datang, ' + esc(p.full_name || S.user.full_name) + '</h2>' +
        '<div class="sub">NIP: ' + esc(p.employee_no || '-') + ' | NIK: ' + esc(p.nik || '-') + ' | ' +
        esc(p.profession || 'Profesi belum diisi') + ' | ' + esc(p.work_unit || 'Unit tujuan belum diisi') + '</div></div>' +
        '<div class="page-actions"><a class="btn btn-outline" href="#/biodata">' + icon('edit') + ' Perbarui Biodata</a></div></div>' +

      '<div style="display:flex;align-items:center;gap:16px;margin-bottom:18px" class="card">' +
        avatarHtml(p.avatar_url, p.full_name, 'lg') +
        '<div><div style="font-weight:800;font-size:17px;color:var(--navy)">' + esc(p.full_name || '-') + '</div>' +
        '<div style="color:var(--text-2);font-size:13px">' + esc(p.position || '-') + ' | ' + esc(p.work_unit || '-') + '</div>' +
        '<div style="color:var(--text-2);font-size:13px;margin-top:4px">TTL: ' + esc(p.place_of_birth || '-') + ', ' + fmtD(p.date_of_birth) +
        ' | HP: ' + esc(p.phone || '-') + '</div></div>' +
      '</div>' +

      '<div class="stat-grid">' +
        '<div class="stat-card"><div class="ico">' + icon('list') + '</div><div class="val">' + stat.total + '</div><div class="lbl">Total Skill Ditugaskan</div></div>' +
        '<div class="stat-card accent-teal"><div class="ico">' + icon('play') + '</div><div class="val">' + stat.sedang_diuji + '</div><div class="lbl">Sedang Diuji</div></div>' +
        '<div class="stat-card accent-green"><div class="ico">' + icon('checkCircle') + '</div><div class="val">' + stat.selesai + '</div><div class="lbl">Selesai</div></div>' +
        '<div class="stat-card accent-amber"><div class="ico">' + icon('clock') + '</div><div class="val">' + stat.belum_diuji + '</div><div class="lbl">Belum Diuji</div></div>' +
        '<div class="stat-card accent-red"><div class="ico">' + icon('alert') + '</div><div class="val">' + stat.perlu_uji_ulang + '</div><div class="lbl">Perlu Uji Ulang</div></div>' +
        completenessHtml +
      '</div>' +

      nextHtml +

      '<div class="dash-grid" style="margin-top:18px">' +
        '<div class="card"><div class="card-title">' + icon('award') + ' Ringkasan Hasil Ujian' +
          '<span class="hint">Rata-rata skor: ' + fmtNum(sum.rata_rata) + '</span></div>' +
          '<table class="data"><thead><tr><th>Skill</th><th class="num">Skor</th><th>Status</th><th>Tanggal</th></tr></thead>' +
          '<tbody>' + (recentRows || '<tr><td colspan="4">' + emptyBlock('Belum ada hasil ujian') + '</td></tr>') + '</tbody></table>' +
          '<div style="margin-top:12px"><a class="btn btn-outline btn-sm" href="#/hasil-ujian">Lihat Semua Hasil</a></div>' +
        '</div>' +
        '<div class="card"><div class="card-title">' + icon('chart') + ' Distribusi Status</div>' +
          '<div class="chart-box"><canvas id="ch-peserta"></canvas></div>' +
        '</div>' +
      '</div>');

    makeChart('ch-peserta', {
      type: 'doughnut',
      data: {
        labels: ['Selesai', 'Sedang Diuji', 'Belum Diuji', 'Perlu Uji Ulang'],
        datasets: [{ data: [stat.selesai, stat.sedang_diuji, stat.belum_diuji, stat.perlu_uji_ulang], backgroundColor: CHART_COLORS, borderWidth: 2, borderColor: '#fff' }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    });
  } catch (err) {
    renderView('Dashboard Peserta', errorBlock(err.message));
  }
}

async function vBiodata() {
  renderView('Biodata Saya', loadingBlock(6));
  try {
    const d = await api('GET', '/participants/me/profile');
    const p = d.profile;
    renderView('Biodata Saya',
      '<div class="page-head"><div><h2>Biodata Saya</h2><div class="sub">Lengkapi data diri Anda. Data biodata wajib diisi seluruhnya (NIP opsional).</div></div></div>' +
      '<div class="card">' +
        '<div class="card-title">' + icon('camera') + ' Foto Profil (Avatar)</div>' +
        '<div class="field-avatar-preview">' +
          '<span id="avatar-box">' + avatarHtml(p.avatar_url, p.full_name, 'lg') + '</span>' +
          '<div>' +
            '<input type="file" id="avatar-file" accept=".jpg,.jpeg,.png" style="display:none">' +
            '<button type="button" class="btn btn-outline" id="btn-avatar">' + icon('camera') + ' Unggah Avatar</button>' +
            '<div class="form-hint">Format JPG/JPEG/PNG, maksimal 2 MB. Rasio 1:1 disarankan agar tidak terdistorsi.</div>' +
            '<div id="avatar-err" class="form-alert hidden" style="margin-top:8px"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title">' + icon('user') + ' Data Diri</div>' +
        '<div class="form-grid">' +
          '<div class="field full"><label>Nama Lengkap <span class="req">*</span></label><input type="text" id="bf-name" maxlength="150" value="' + esc(p.full_name || '') + '"></div>' +
          '<div class="field"><label>NIK <span class="req">*</span></label><input type="text" id="bf-nik" maxlength="16" inputmode="numeric" value="' + esc(p.nik || '') + '"><div class="form-hint">16 digit angka.</div></div>' +
          '<div class="field"><label>NIP (opsional)</label><input type="text" id="bf-nip" maxlength="18" inputmode="numeric" value="' + esc(p.employee_no || '') + '"></div>' +
          '<div class="field"><label>Tempat Lahir <span class="req">*</span></label><input type="text" id="bf-pob" maxlength="100" value="' + esc(p.place_of_birth || '') + '"></div>' +
          '<div class="field"><label>Tanggal Lahir <span class="req">*</span></label><input type="date" id="bf-dob" value="' + dateInput(p.date_of_birth) + '"></div>' +
          '<div class="field"><label>Jenis Kelamin <span class="req">*</span></label><select id="bf-gender">' +
            '<option value="">- Pilih -</option><option value="L"' + (p.gender === 'L' ? ' selected' : '') + '>Laki-laki</option>' +
            '<option value="P"' + (p.gender === 'P' ? ' selected' : '') + '>Perempuan</option></select></div>' +
          '<div class="field"><label>Profesi <span class="req">*</span></label><input type="text" id="bf-prof" maxlength="100" placeholder="Contoh: Perawat, Bidan, Sanitarian" value="' + esc(p.profession || '') + '"></div>' +
          '<div class="field"><label>Jabatan <span class="req">*</span></label><input type="text" id="bf-pos" maxlength="100" value="' + esc(p.position || '') + '"></div>' +
          '<div class="field full"><label>Unit Tujuan <span class="req">*</span></label><input type="text" id="bf-unit" maxlength="150" value="' + esc(p.work_unit || '') + '"></div>' +
          '<div class="field"><label>Nomor HP <span class="req">*</span></label><input type="tel" id="bf-phone" maxlength="17" placeholder="08xxxxxxxxxx" value="' + esc(p.phone || '') + '"></div>' +
          '<div class="field"><label>Email <span class="req">*</span></label><input type="email" id="bf-email" maxlength="150" value="' + esc(p.email || '') + '"></div>' +
        '</div>' +
        '<div id="bf-error" class="form-alert hidden" style="margin-top:12px"></div>' +
        '<div style="margin-top:16px;display:flex;gap:10px">' +
          '<button type="button" class="btn btn-primary" id="bf-save">' + icon('check') + ' Simpan Biodata</button>' +
        '</div>' +
      '</div>');

    qs('#btn-avatar').addEventListener('click', () => qs('#avatar-file').click());
    qs('#avatar-file').addEventListener('change', async e => {
      const f = e.target.files[0];
      const errBox = qs('#avatar-err');
      errBox.classList.add('hidden');
      if (!f) return;
      if (!['image/jpeg', 'image/jpg', 'image/png'].includes(f.type)) {
        errBox.textContent = 'Format harus JPG, JPEG, atau PNG.'; errBox.classList.remove('hidden'); return;
      }
      if (f.size > 2 * 1024 * 1024) {
        errBox.textContent = 'Ukuran maksimal 2 MB.'; errBox.classList.remove('hidden'); return;
      }
      const fd = new FormData();
      fd.append('avatar', f);
      try {
        const r = await api('POST', '/avatar', fd);
        qs('#avatar-box').innerHTML = avatarHtml(r.avatar_url, S.user.full_name, 'lg');
        S.user.avatar_url = r.avatar_url;
        toast('Avatar berhasil diperbarui.', 'success');
        const topAvatar = document.querySelector('.topbar-user .avatar');
        if (topAvatar) topAvatar.outerHTML = avatarHtml(r.avatar_url, S.user.full_name);
      } catch (err) {
        errBox.textContent = err.message; errBox.classList.remove('hidden');
      }
      e.target.value = '';
    });

    qs('#bf-save').addEventListener('click', async () => {
      const errBox = qs('#bf-error');
      errBox.classList.add('hidden');
      const body = {
        full_name: val('bf-name'), nik: val('bf-nik'), employee_no: val('bf-nip'),
        place_of_birth: val('bf-pob'), date_of_birth: val('bf-dob'), gender: val('bf-gender'),
        profession: val('bf-prof'), position: val('bf-pos'), work_unit: val('bf-unit'),
        phone: val('bf-phone'), email: val('bf-email')
      };
      try {
        const r = await api('PUT', '/participants/me/profile', body);
        S.user.full_name = r.profile.full_name || S.user.full_name;
        const metaName = document.querySelector('.user-meta .name');
        if (metaName) metaName.textContent = S.user.full_name;
        toast('Biodata berhasil disimpan.', 'success');
        vBiodata();
      } catch (err) {
        errBox.textContent = err.message; errBox.classList.remove('hidden');
      }
    });
  } catch (err) {
    renderView('Biodata Saya', errorBlock(err.message));
  }
}

async function vDaftarSkill() {
  renderView('Daftar Skill', loadingBlock(5));
  try {
    const d = await api('GET', '/participants/me/skills');
    const rows = d.data.map(r =>
      '<tr>' +
        '<td><b>' + esc(r.skill_name) + '</b>' + (r.skill_code ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.skill_code) + '</span>' : '') + '</td>' +
        '<td>' + esc(r.category || '-') + '</td>' +
        '<td style="max-width:280px">' + esc(r.description || '-') + '</td>' +
        '<td>' + esc(r.examiner_name || '-') + '</td>' +
        '<td>' + (r.scheduled_date ? fmtD(r.scheduled_date) + (r.scheduled_time ? '<br><span style="font-size:11.5px;color:var(--muted)">pukul ' + esc(r.scheduled_time.slice(0, 5)) + '</span>' : '') : '-') + '</td>' +
        '<td>' + badge(r.status) + '</td>' +
      '</tr>'
    ).join('');
    renderView('Daftar Skill',
      '<div class="page-head"><div><h2>Daftar Skill</h2>' +
        '<div class="sub">Daftar skill yang ditugaskan kepada Anda beserta status dan jadwal ujian (read-only).</div></div></div>' +
      '<div class="card">' +
        (d.data.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Skill</th><th>Kategori</th><th>Deskripsi</th><th>Penguji</th><th>Jadwal</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : emptyBlock('Belum ada skill yang ditugaskan', 'Skill akan muncul di sini setelah Penguji menetapkannya.')) +
      '</div>');
  } catch (err) {
    renderView('Daftar Skill', errorBlock(err.message));
  }
}

async function vHasilUjianPeserta() {
  renderView('Hasil Ujian', loadingBlock(5));
  try {
    const d = await api('GET', '/participants/me/results');
    const detailRows = d.data.map(r => {
      const comps = (r.components || []).map(c =>
        '<tr><td>' + esc(c.competency_name) + '</td><td class="num">' + fmtNum(c.score) + ' / ' + fmtNum(c.max_score) + '</td><td class="num">' + fmtNum(c.weight) + '%</td></tr>'
      ).join('');
      return '<tr>' +
        '<td><b>' + esc(r.skill_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.skill_category || '-') + '</span></td>' +
        '<td class="num"><b>' + fmtNum(r.total_score) + '</b></td>' +
        '<td class="num">' + fmtNum(r.passing_standard) + '</td>' +
        '<td>' + badge(r.final_status) + '</td>' +
        '<td style="max-width:240px">' + esc(r.examiner_notes || '-') + '</td>' +
        '<td>' + esc(r.examiner_name || '-') + '</td>' +
        '<td>' + fmtD(r.finalized_at) + '</td>' +
        '<td><button type="button" class="btn btn-outline btn-sm" data-detail="' + r.id + '">' + icon('eye') + ' Detail</button></td>' +
      '</tr><tr class="detail-row hidden" id="det-' + r.id + '"><td colspan="8" style="background:#F8FAFF">' +
        (comps ? '<div style="font-weight:700;color:var(--navy);margin-bottom:8px">Rincian Skor per Komponen</div>' +
          '<table class="data" style="min-width:0"><thead><tr><th>Komponen Kompetensi</th><th class="num">Skor</th><th class="num">Bobot</th></tr></thead><tbody>' + comps + '</tbody></table>'
        : '<i style="color:var(--muted)">Rincian komponen tidak tersedia.</i>') +
      '</td></tr>';
    }).join('');

    renderView('Hasil Ujian',
      '<div class="page-head"><div><h2>Hasil Ujian</h2>' +
        '<div class="sub">Hasil uji keterampilan Anda (read-only). Nilai muncul otomatis setelah penguji memfinalisasi penilaian.</div></div></div>' +
      '<div class="card">' +
        (d.data.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Skill</th><th class="num">Total Skor</th><th class="num">Standar Kelulusan</th><th>Status</th><th>Catatan Penguji</th><th>Penguji</th><th>Tanggal</th><th></th></tr></thead><tbody>' + detailRows + '</tbody></table></div>'
          : emptyBlock('Belum ada hasil ujian', 'Hasil akan tersedia setelah penilaian Anda difinalisasi oleh penguji.')) +
      '</div>');

    document.querySelectorAll('button[data-detail]').forEach(b => {
      b.addEventListener('click', () => {
        const row = document.getElementById('det-' + b.dataset.detail);
        if (row) row.classList.toggle('hidden');
      });
    });
  } catch (err) {
    renderView('Hasil Ujian', errorBlock(err.message));
  }
}

/* ==========================================================================
   DASHBOARD PENGUJI
   ========================================================================== */
async function vPengujiDashboard() {
  renderView('Dashboard Penguji', loadingBlock(6));
  try {
    const d = await api('GET', '/dashboard/me');
    const st = d.stats;
    renderView('Dashboard Penguji',
      '<div class="page-head"><div><h2>Selamat Datang, ' + esc(S.user.full_name) + '</h2>' +
        '<div class="sub">Ringkasan tugas uji keterampilan Anda</div></div>' +
        '<div class="page-actions"><a class="btn btn-primary" href="#/penilaian">' + icon('edit') + ' Mulai Menilai</a></div></div>' +
      '<div class="stat-grid">' +
        '<div class="stat-card"><div class="ico">' + icon('users') + '</div><div class="val">' + st.peserta_ditugaskan + '</div><div class="lbl">Peserta Ditugaskan</div></div>' +
        '<div class="stat-card accent-amber"><div class="ico">' + icon('play') + '</div><div class="val">' + st.sedang_diuji + '</div><div class="lbl">Sedang Diuji</div></div>' +
        '<div class="stat-card"><div class="ico">' + icon('clock') + '</div><div class="val">' + st.belum_diuji + '</div><div class="lbl">Menunggu Ujian</div></div>' +
        '<div class="stat-card accent-green"><div class="ico">' + icon('checkCircle') + '</div><div class="val">' + st.selesai + '</div><div class="lbl">Selesai Dinilai</div></div>' +
        '<div class="stat-card accent-teal"><div class="ico">' + icon('calendar') + '</div><div class="val">' + st.jadwal_akan_datang + '</div><div class="lbl">Jadwal Terdekat</div></div>' +
        '<div class="stat-card"><div class="ico">' + icon('award') + '</div><div class="val">' + st.selesai_bulan_ini + '</div><div class="lbl">Finalisasi Bulan Ini</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-title">' + icon('clock') + ' Progres Penilaian Terbaru</div>' +
        (d.recent.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>Skill</th><th class="num">Skor</th><th>Status</th><th>Waktu</th></tr></thead><tbody>' +
            d.recent.map(r =>
              '<tr><td>' + esc(r.participant_name) + '</td><td>' + esc(r.skill_name) + '</td>' +
              '<td class="num">' + (r.is_finalized ? fmtNum(r.total_score) : '-') + '</td>' +
              '<td>' + badge(r.is_finalized ? (r.skill_status) : 'sedang_diuji') + '</td>' +
              '<td>' + fmtDT(r.finalized_at || r.started_at || new Date()) + '</td></tr>'
            ).join('') + '</tbody></table></div>'
          : emptyBlock('Belum ada aktivitas penilaian', 'Mulai dari menu Peserta Uji atau Penetapan Skill.')) +
      '</div>');
  } catch (err) {
    renderView('Dashboard Penguji', errorBlock(err.message));
  }
}

/* ==========================================================================
   HALAMAN PENGUJI
   ========================================================================== */
const PJ = { q: '', status: '', page: 1 };

async function vPesertaUji() {
  renderView('Peserta Uji', loadingBlock(5));
  const F = PJ;
  const load = async () => {
    try {
      const d = await api('GET', '/examiners/me/participants?q=' + encodeURIComponent(F.q) +
        '&status=' + encodeURIComponent(F.status) + '&page=' + F.page + '&per_page=10');
      const rows = d.data.map(r =>
        '<tr>' +
          '<td><div style="display:flex;align-items:center;gap:10px">' + avatarHtml(r.avatar_url, r.full_name) +
          '<div><b>' + esc(r.full_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.username) + '</span></div></div></td>' +
          '<td>' + esc(r.nik || '-') + '</td>' +
          '<td>' + esc(r.work_unit || '-') + '</td>' +
          '<td>' + esc(r.profession || '-') + '</td>' +
          '<td class="num">' + r.selesai + ' / ' + r.total_skill + '</td>' +
          '<td class="num">' + r.berjalan + '</td>' +
          '<td><button type="button" class="btn btn-outline btn-sm" data-id="' + r.id + '">' + icon('eye') + ' Detail</button></td>' +
        '</tr>'
      ).join('');
      renderView('Peserta Uji',
        '<div class="page-head"><div><h2>Peserta Uji</h2>' +
          '<div class="sub">Peserta yang ditugaskan kepada Anda oleh Superadmin. Anda hanya dapat mengakses peserta ini.</div></div></div>' +
        '<div class="filter-bar">' +
          '<div class="field grow"><label>Cari Nama / NIK / Username</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Ketik untuk mencari..."></div>' +
          '<div class="field"><label>Status</label><select id="f-status">' +
            '<option value=""' + (F.status === '' ? ' selected' : '') + '>Semua</option>' +
            '<option value="berjalan"' + (F.status === 'berjalan' ? ' selected' : '') + '>Masih Ada Ujian Berjalan</option>' +
            '<option value="selesai"' + (F.status === 'selesai' ? ' selected' : '') + '>Semua Ujian Selesai</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>NIK</th><th>Unit Tujuan</th><th>Profesi</th><th class="num">Skill Selesai</th><th class="num">Berjalan</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada peserta ditugaskan', 'Superadmin akan menugaskan peserta kepada Anda melalui Manajemen Ujian.')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>' +
        '</div>');
      renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      document.querySelectorAll('button[data-id]').forEach(b => {
        b.addEventListener('click', () => { location.hash = '#/peserta-uji-detail/' + b.dataset.id; });
      });
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
      const sSel = document.getElementById('f-status');
      if (sSel) sSel.addEventListener('change', () => { F.status = sSel.value; F.page = 1; load(); });
    } catch (err) {
      renderView('Peserta Uji', errorBlock(err.message));
    }
  };
  load();
}

async function vPesertaDetail(id) {
  renderView('Detail Peserta', loadingBlock(6));
  try {
    const d = await api('GET', '/examiners/me/participants/' + encodeURIComponent(id));
    const p = d.participant;
    const skillRows = d.skills.map(r =>
      '<tr><td><b>' + esc(r.skill_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.category || '-') + '</span></td>' +
      '<td>' + (r.scheduled_date ? fmtD(r.scheduled_date) + (r.scheduled_time ? ' ' + esc(String(r.scheduled_time).slice(0, 5)) : '') : '-') + '</td>' +
      '<td>' + badge(r.status) + '</td>' +
      '<td><a class="btn btn-teal btn-sm" href="#/penilaian/' + r.id + '">' + icon('edit') + ' Nilai</a></td></tr>'
    ).join('');
    const histRows = d.history.map(r =>
      '<tr><td>' + esc(r.skill_name) + '</td><td class="num">' + (r.is_finalized ? fmtNum(r.total_score) : '(draf)') + '</td>' +
      '<td>' + badge(r.is_finalized ? 'selesai' : 'sedang_diuji') + '</td>' +
      '<td>' + fmtDT(r.finalized_at || r.started_at) + '</td></tr>'
    ).join('');
    renderView('Detail Peserta',
      '<div class="page-head"><div style="display:flex;align-items:center;gap:10px">' +
        '<a class="btn btn-outline btn-sm" href="#/peserta-uji">' + icon('back') + ' Kembali</a>' +
        '<h2>Detail Peserta</h2></div></div>' +
      '<div class="card">' +
        '<div style="display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap">' +
          avatarHtml(p.avatar_url, p.full_name, 'lg') +
          '<div style="flex:1;min-width:260px"><dl class="dl">' +
            '<dt>Nama Lengkap</dt><dd>' + esc(p.full_name || '-') + '</dd>' +
            '<dt>Username</dt><dd>' + esc(p.username || '-') + '</dd>' +
            '<dt>NIK</dt><dd>' + esc(p.nik || '-') + '</dd>' +
            '<dt>NIP</dt><dd>' + esc(p.employee_no || '-') + '</dd>' +
            '<dt>Tempat / Tgl Lahir</dt><dd>' + esc(p.place_of_birth || '-') + ', ' + fmtD(p.date_of_birth) + '</dd>' +
            '<dt>Jenis Kelamin</dt><dd>' + (p.gender === 'L' ? 'Laki-laki' : p.gender === 'P' ? 'Perempuan' : '-') + '</dd>' +
            '<dt>Profesi</dt><dd>' + esc(p.profession || '-') + '</dd>' +
            '<dt>Jabatan</dt><dd>' + esc(p.position || '-') + '</dd>' +
            '<dt>Unit Tujuan</dt><dd>' + esc(p.work_unit || '-') + '</dd>' +
            '<dt>Nomor HP</dt><dd>' + esc(p.phone || '-') + '</dd>' +
          '</dl></div>' +
        '</div>' +
      '</div>' +
      '<div class="card"><div class="card-title">' + icon('list') + ' Skill & Status Ujian</div>' +
        (d.skills.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Skill</th><th>Jadwal</th><th>Status</th><th></th></tr></thead><tbody>' + skillRows + '</tbody></table></div>'
          : emptyBlock('Belum ada skill ditetapkan')) +
      '</div>' +
      '<div class="card"><div class="card-title">' + icon('clock') + ' Riwayat Penilaian</div>' +
        (d.history.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Skill</th><th class="num">Skor</th><th>Status</th><th>Waktu</th></tr></thead><tbody>' + histRows + '</tbody></table></div>'
          : emptyBlock('Belum ada riwayat penilaian')) +
      '</div>');
  } catch (err) {
    renderView('Detail Peserta', errorBlock(err.message));
  }
}

async function vPenetapan() {
  renderView('Penetapan Skill & Jadwal', loadingBlock(6));
  try {
    const [participants, skills, schedules] = await Promise.all([
      api('GET', '/examiners/me/participants?per_page=50'),
      api('GET', '/skills?active=true&per_page=100'),
      api('GET', '/examiners/me/schedules')
    ]);

    const schedRows = schedules.data.map(r =>
      '<tr><td>' + esc(r.participant_name) + '</td><td>' + esc(r.skill_name) + '</td>' +
      '<td>' + fmtD(r.scheduled_date) + (r.scheduled_time ? ' ' + esc(String(r.scheduled_time).slice(0, 5)) : '') + '</td>' +
      '<td>' + esc(r.location || '-') + '</td><td>' + badge(r.skill_status) + '</td>' +
      '<td>' + (['belum_diuji', 'sedang_diuji'].includes(r.skill_status)
        ? '<button type="button" class="btn btn-outline btn-sm" data-edit="' + r.participant_skill_id + '" data-name="' + esc(r.participant_name + ' - ' + r.skill_name) + '">' + icon('edit') + ' Ubah</button>'
        : '<span style="color:var(--muted);font-size:12px">Terkunci</span>') + '</td></tr>'
    ).join('');

    const skillCheckRows = skills.data.map((s, i) =>
      '<tr><td style="width:36px"><input type="checkbox" class="ps-check" id="psk-' + i + '" data-skill="' + s.id + '" data-name="' + esc(s.name) + '"></td>' +
      '<td><b>' + esc(s.name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + esc(s.category || '-') + '</span></td>' +
      '<td>' + fmtNum(s.passing_standard, 0) + '</td>' +
      '<td><input type="date" class="ps-date" id="psd-' + i + '" disabled style="max-width:170px"></td></tr>'
    ).join('');

    const optParticipants = participants.data.map(p =>
      '<option value="' + p.id + '">' + esc(p.full_name) + (p.nik ? ' (' + esc(p.nik) + ')' : '') + '</option>'
    ).join('');

    renderView('Penetapan Skill & Jadwal',
      '<div class="page-head"><div><h2>Penetapan Skill & Jadwal Ujian</h2>' +
        '<div class="sub">Tetapkan skill untuk peserta yang ditugaskan kepada Anda beserta jadwal ujian. Perubahan dapat dilakukan selama ujian belum selesai.</div></div></div>' +
      '<div class="card">' +
        '<div class="card-title">' + icon('clipboard') + ' Tetapkan Skill Baru</div>' +
        '<div class="form-grid">' +
          '<div class="field full"><label>Peserta <span class="req">*</span></label><select id="pt-participant">' +
            '<option value="">- Pilih peserta -</option>' + optParticipants + '</select></div>' +
          '<div class="field"><label>Lokasi Ujian</label><input type="text" id="pt-location" maxlength="150" placeholder="Contoh: Ruang Simulator Puskesmas X"></div>' +
          '<div class="field"><label>Catatan</label><input type="text" id="pt-notes" maxlength="500" placeholder="Opsional"></div>' +
        '</div>' +
        (skills.data.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th></th><th>Skill</th><th>Standar Kelulusan</th><th>Tanggal Ujian (wajib bila dipilih)</th></tr></thead><tbody>' + skillCheckRows + '</tbody></table></div>'
          : '<div class="banner warn">' + icon('alert') + '<div>Belum ada skill aktif pada master data. Minta Superadmin membuat Master Data Skill terlebih dahulu.</div></div>') +
        '<div id="pt-error" class="form-alert hidden" style="margin-top:12px"></div>' +
        '<div style="margin-top:14px"><button type="button" class="btn btn-primary" id="pt-save">' + icon('check') + ' Simpan Penetapan</button></div>' +
      '</div>' +
      '<div class="card"><div class="card-title">' + icon('calendar') + ' Penetapan & Jadwal Saat Ini</div>' +
        (schedules.data.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>Skill</th><th>Jadwal</th><th>Lokasi</th><th>Status</th><th></th></tr></thead><tbody>' + schedRows + '</tbody></table></div>'
          : emptyBlock('Belum ada penetapan skill')) +
      '</div>');

    document.querySelectorAll('.ps-check').forEach(cb => {
      cb.addEventListener('change', () => {
        const idx = cb.id.replace('psk-', '');
        const dateIn = document.getElementById('psd-' + idx);
        if (dateIn) dateIn.disabled = !cb.checked;
      });
    });

    qs('#pt-save').addEventListener('click', async () => {
      const errBox = qs('#pt-error');
      errBox.classList.add('hidden');
      const pid = val('pt-participant');
      if (!pid) { errBox.textContent = 'Pilih peserta terlebih dahulu.'; errBox.classList.remove('hidden'); return; }
      const items = [];
      let missingDate = null;
      document.querySelectorAll('.ps-check:checked').forEach(cb => {
        const idx = cb.id.replace('psk-', '');
        const dateIn = document.getElementById('psd-' + idx);
        if (dateIn && dateIn.value) {
          items.push({ skill_id: cb.dataset.skill, scheduled_date: dateIn.value, location: val('pt-location') || null, notes: val('pt-notes') || null });
        } else if (!missingDate) {
          missingDate = cb.dataset.name;
        }
      });
      if (missingDate) { errBox.textContent = 'Isi tanggal ujian untuk skill "' + missingDate + '".'; errBox.classList.remove('hidden'); return; }
      if (!items.length) { errBox.textContent = 'Centang minimal satu skill beserta tanggalnya.'; errBox.classList.remove('hidden'); return; }
      try {
        const r = await api('POST', '/examiners/me/penetapan', { participant_id: pid, items });
        toast(r.message || 'Penetapan skill tersimpan.', 'success');
        vPenetapan();
      } catch (err) {
        errBox.textContent = err.message; errBox.classList.remove('hidden');
      }
    });

    document.querySelectorAll('button[data-edit]').forEach(b => {
      b.addEventListener('click', () => openEditScheduleModal(b.dataset.edit, b.dataset.name));
    });
  } catch (err) {
    renderView('Penetapan Skill & Jadwal', errorBlock(err.message));
  }
}

function openEditScheduleModal(psId, name) {
  openModal({
    title: 'Ubah Jadwal: ' + name,
    body:
      '<div class="field"><label>Tanggal Ujian <span class="req">*</span></label><input type="date" id="es-date"></div>' +
      '<div class="field"><label>Jam</label><input type="time" id="es-time"></div>' +
      '<div class="field"><label>Lokasi</label><input type="text" id="es-location" maxlength="150"></div>' +
      '<div class="field"><label>Catatan</label><textarea id="es-notes" maxlength="500"></textarea></div>',
    footer:
      '<button type="button" class="btn btn-outline" id="es-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="es-save">' + icon('check') + ' Simpan Perubahan</button>',
    onOpen() {
      qs('#es-cancel').addEventListener('click', closeModal);
      qs('#es-save').addEventListener('click', async () => {
        if (!val('es-date')) { toast('Tanggal ujian wajib diisi.', 'warn'); return; }
        try {
          await api('PUT', '/examiners/me/penetapan/' + encodeURIComponent(psId), {
            scheduled_date: val('es-date'),
            scheduled_time: val('es-time') || null,
            location: val('es-location') || null,
            notes: val('es-notes') || null
          });
          closeModal();
          toast('Jadwal berhasil diperbarui.', 'success');
          vPenetapan();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

async function vKompetensi() {
  renderView('Daftar Kompetensi', loadingBlock(5));
  try {
    const skills = await api('GET', '/skills?active=true&per_page=100');
    const optSkills = skills.data.map(s => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('');
    renderView('Daftar Kompetensi',
      '<div class="page-head"><div><h2>Daftar Kompetensi (Master)</h2>' +
        '<div class="sub">Referensi kompetensi, indikator, bobot, dan standar kelulusan per skill. Halaman ini bersifat read-only.</div></div></div>' +
      '<div class="card">' +
        '<div class="filter-bar"><div class="field grow"><label>Pilih Skill untuk Melihat Komponen Penilaiannya</label>' +
          '<select id="kc-skill"><option value="">- Semua kompetensi master -</option>' + optSkills + '</select></div></div>' +
        '<div id="kc-body">' + loadingBlock(3) + '</div>' +
      '</div>');

    const loadBody = async skillId => {
      const body = qs('#kc-body');
      body.innerHTML = loadingBlock(3);
      try {
        const d = await api('GET', '/examiners/me/competencies' + (skillId ? '?skill_id=' + encodeURIComponent(skillId) : ''));
        if (skillId) {
          const sk = d.skill;
          const comps = d.data.map(c => {
            const inds = (c.indicators || []).map(i =>
              '<li><span style="color:var(--teal)">' + icon('check', 14) + '</span><span><b>' + esc(i.name) + '</b>' +
              (i.expected ? ' - standar: ' + esc(i.expected) : '') + '</span></li>'
            ).join('');
            return '<div class="comp-row"><div class="head"><span class="name">' + esc(c.name) + '</span>' +
              '<span class="meta">Bobot ' + fmtNum(c.weight) + '% | Nilai maks ' + fmtNum(c.max_score) + ' | ' + (c.indicator_count || (c.indicators || []).length) + ' indikator</span></div>' +
              '<div style="font-size:12.5px;color:var(--text-2)">' + esc(c.description || '-') + '</div>' +
              (inds ? '<ul class="ind-list">' + inds + '</ul>' : '<div class="form-hint" style="margin-top:6px">Belum ada indikator.</div>') +
            '</div>';
          }).join('');
          body.innerHTML =
            (sk ? '<div class="banner info">' + icon('book') + '<div><b>' + esc(sk.name) + '</b> (' + esc(sk.category || '-') +
              ') - Standar kelulusan: <b>' + fmtNum(sk.passing_standard) + '</b></div></div>' : '') +
            (comps || emptyBlock('Skill ini belum memiliki komponen kompetensi', 'Komponen diatur oleh Superadmin pada Master Data Skill.'));
        } else {
          const rows = d.data.map(c =>
            '<tr><td><b>' + esc(c.name) + '</b>' + (c.code ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(c.code) + '</span>' : '') + '</td>' +
            '<td style="max-width:380px">' + esc(c.description || '-') + '</td>' +
            '<td class="num">' + c.indicator_count + '</td></tr>'
          ).join('');
          body.innerHTML = rows
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Kompetensi</th><th>Deskripsi</th><th class="num">Indikator</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada kompetensi master');
        }
      } catch (err) {
        body.innerHTML = errorBlock(err.message);
      }
    };
    qs('#kc-skill').addEventListener('change', e => loadBody(e.target.value));
    await loadBody('');
  } catch (err) {
    renderView('Daftar Kompetensi', errorBlock(err.message));
  }
}

async function vPenilaian() {
  renderView('Pelaksanaan Penilaian', loadingBlock(5));
  try {
    const d = await api('GET', '/examiners/me/assessment-queue');
    const rows = d.data.map(r => {
      const statusBadgeHtml = r.correction_authorized && r.is_finalized
        ? '<span class="badge badge-amber">Koreksi Diizinkan</span> ' + badge('selesai')
        : badge(r.status);
      return '<tr>' +
        '<td><b>' + esc(r.participant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">NIK ' + esc(r.nik || '-') + ' | ' + esc(r.work_unit || '-') + '</span></td>' +
        '<td><b>' + esc(r.skill_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.category || '-') + '</span></td>' +
        '<td>' + (r.scheduled_date ? fmtD(r.scheduled_date) : '-') + '</td>' +
        '<td>' + statusBadgeHtml + '</td>' +
        '<td><a class="btn btn-teal btn-sm" href="#/penilaian/' + r.id + '">' + icon('edit') + ' ' +
          (r.is_finalized && !r.correction_authorized ? 'Lihat' : (r.status === 'belum_diuji' ? 'Mulai' : 'Nilai')) + '</a></td>' +
      '</tr>';
    }).join('');
    renderView('Pelaksanaan Penilaian',
      '<div class="page-head"><div><h2>Antrian Penilaian</h2>' +
        '<div class="sub">Skill yang perlu Anda nilai, sedang dinilai, atau menunggu koreksi. Klik tombol untuk membuka lembar penilaian.</div></div></div>' +
      '<div class="card">' +
        (d.data.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>Skill</th><th>Jadwal</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : emptyBlock('Antrian kosong', 'Tidak ada skill yang perlu dinilai saat ini. Tetapkan skill terlebih dahulu di menu Penetapan Skill.')) +
      '</div>');
  } catch (err) {
    renderView('Pelaksanaan Penilaian', errorBlock(err.message));
  }
}

/* ------------------------- Lembar penilaian -------------------------------- */
let PEN = null;

async function vPenilaianEksekusi(psId) {
  renderView('Lembar Penilaian', loadingBlock(7));
  try {
    const d = await api('GET', '/assessments?participant_skill_id=' + encodeURIComponent(psId));
    PEN = d;
    const ps = d.participant_skill;
    const a = d.assessment;
    const locked = Boolean(a && a.is_finalized && !a.correction_authorized);
    const correcting = Boolean(a && a.is_finalized && a.correction_authorized);
    const editable = !locked && d.session && d.components.length > 0 && d.weight_total === 100;

    const compRows = d.components.map((c, i) => {
      const det = (d.details || []).find(x => x.skill_competency_id === c.skill_competency_id);
      const inds = (d.indicators_by_competency[c.competency_id] || []).map(ind =>
        '<li><input type="checkbox" class="ck-ind" data-ck="' + ind.id + '"' +
        (a && Array.isArray(a.checklist_state) && a.checklist_state.includes(ind.id) ? ' checked' : '') +
        (locked ? ' disabled' : '') + '><span><b>' + esc(ind.name) + '</b>' +
        (ind.expected ? '<br><span style="font-size:11.5px;color:var(--muted)">Standar: ' + esc(ind.expected) + '</span>' : '') + '</span></li>'
      ).join('');
      return '<div class="comp-row">' +
        '<div class="head"><span class="name">' + (i + 1) + '. ' + esc(c.competency_name) + '</span>' +
        '<span class="meta">Bobot ' + fmtNum(c.weight) + '% | Maks ' + fmtNum(c.max_score) + '</span></div>' +
        '<div style="font-size:12.5px;color:var(--text-2);margin-bottom:6px">' + esc(c.description || '-') + '</div>' +
        (inds ? '<ul class="ind-list">' + inds + '</ul>' : '') +
        '<div class="score-inline">' +
          '<label style="font-size:12.5px;color:var(--text-2)">Nilai:</label>' +
          '<input type="number" class="comp-score" id="cs-' + i + '" data-sc="' + c.skill_competency_id + '" ' +
            'min="0" max="' + c.max_score + '" step="0.01" value="' + (det ? det.score : '') + '"' + (locked ? ' disabled' : '') + '>' +
          '<span class="max">/ ' + fmtNum(c.max_score) + '</span>' +
        '</div>' +
        '<div class="field" style="margin:8px 0 0"><label style="font-size:12.5px">Catatan Komponen</label>' +
          '<input type="text" class="comp-note" id="cn-' + i + '" data-sc="' + c.skill_competency_id + '" maxlength="500" value="' + esc(det ? det.notes || '' : '') + '"' + (locked ? ' disabled' : '') + '></div>' +
      '</div>';
    }).join('');

    const banner = locked
      ? '<div class="banner danger">' + icon('lock') + '<div><b>Penilaian sudah difinalisasi dan TERKUNCI.</b> ' +
        'Perubahan hanya dapat dilakukan melalui proses koreksi yang diotorisasi Superadmin beserta alasan resmi.</div></div>'
      : correcting
        ? '<div class="banner warn">' + icon('unlock') + '<div><b>Mode Koreksi Aktif.</b> Superadmin telah mengotorisasi koreksi dengan alasan: "' +
          esc(a.correction_reason || '-') + '". Ubah nilai lalu finalisasi ulang. Semua perubahan tercatat pada audit log.</div></div>'
        : d.session
          ? (d.weight_total !== 100
            ? '<div class="banner warn">' + icon('alert') + '<div><b>Total bobot komponen skill ini ' + fmtNum(d.weight_total) + '% (harus tepat 100%).</b> Minta Superadmin memperbaiki Master Data Skill sebelum nilai dapat disimpan.</div></div>'
            : '<div class="banner info">' + icon('info') + '<div>Sesi ujian berjalan. Isi nilai tiap komponen, centang indikator, lalu simpan draf atau finalisasi.</div></div>')
          : '<div class="banner info">' + icon('play') + '<div>Penilaian belum dimulai. Klik "Mulai Sesi Ujian" untuk memulai sesi penilaian peserta ini.</div></div>';

    const scores = (d.details || []).reduce((s, x) => s + (Number(x.score) / Number(x.max_score)) * Number(x.weight), 0);

    renderView('Lembar Penilaian',
      '<div class="page-head"><div style="display:flex;align-items:center;gap:10px">' +
        '<a class="btn btn-outline btn-sm" href="#/penilaian">' + icon('back') + ' Kembali</a>' +
        '<div><h2>Lembar Penilaian</h2><div class="sub">' + esc(ps.skill_name) + ' - ' + esc(d.participant ? d.participant.full_name : '') + '</div></div></div>' +
        '<div class="page-actions">' +
          (d.session ? '<span class="chip ' + (d.weight_total === 100 ? 'ok' : 'bad') + '">Total bobot: ' + fmtNum(d.weight_total) + '%</span>' : '') +
        '</div></div>' +

      '<div class="card"><div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">' +
        avatarHtml(d.participant ? d.participant.avatar_url : null, d.participant ? d.participant.full_name : '', 'lg') +
        '<div style="flex:1;min-width:240px"><dl class="dl">' +
          '<dt>Peserta</dt><dd>' + esc(d.participant ? d.participant.full_name : '-') + '</dd>' +
          '<dt>NIK / NIP</dt><dd>' + esc(d.participant ? d.participant.nik || '-' : '-') + ' / ' + esc(d.participant ? d.participant.employee_no || '-' : '-') + '</dd>' +
          '<dt>Profesi / Unit</dt><dd>' + esc(d.participant ? d.participant.profession || '-' : '-') + ' | ' + esc(d.participant ? d.participant.work_unit || '-' : '-') + '</dd>' +
          '<dt>Skill</dt><dd>' + esc(ps.skill_name) + ' (' + esc(ps.category || '-') + ')</dd>' +
          '<dt>Standar Kelulusan</dt><dd>' + fmtNum(d.participant_skill ? d.participant_skill.passing_standard : '-') + '</dd>' +
          '<dt>Jadwal</dt><dd>' + (d.schedule ? fmtD(d.schedule.scheduled_date) + (d.schedule.scheduled_time ? ' ' + esc(String(d.schedule.scheduled_time).slice(0, 5)) : '') : '-') + '</dd>' +
          '<dt>Status</dt><dd>' + badge(ps.status) + '</dd>' +
        '</dl></div>' +
        '<div>' + (!d.session
          ? '<button type="button" class="btn btn-teal" id="btn-start">' + icon('play') + ' Mulai Sesi Ujian</button>'
          : (locked
            ? '<span class="badge badge-red">Terkunci</span>'
            : '<div style="text-align:center"><div style="font-size:12px;color:var(--muted)">Skor Sementara</div>' +
              '<div style="font-size:28px;font-weight:800;color:var(--navy)" id="live-total">' + fmtNum(scores) + '</div></div>')) +
        '</div>' +
      '</div></div>' +

      banner +

      (d.components.length === 0
        ? '<div class="card">' + emptyBlock('Skill belum memiliki komponen kompetensi', 'Minta Superadmin menambahkan komponen kompetensi dan bobot pada Master Data Skill.') + '</div>'
        : '<div class="card"><div class="card-title">' + icon('clipboard') + ' Komponen Penilaian & Indikator</div>' + compRows + '</div>' +

          '<div class="card"><div class="card-title">' + icon('edit') + ' Catatan & Rekomendasi</div>' +
            '<div class="form-grid">' +
              '<div class="field"><label>Rekomendasi Hasil</label><select id="pe-rec"' + (locked ? ' disabled' : '') + '>' +
                '<option value="">- Pilih rekomendasi (wajib bila di bawah standar) -</option>' +
                '<option value="kompeten"' + (a && a.recommendation === 'kompeten' ? ' selected' : '') + '>Kompeten</option>' +
                '<option value="belum_kompeten"' + (a && a.recommendation === 'belum_kompeten' ? ' selected' : '') + '>Belum Kompeten</option>' +
                '<option value="perlu_uji_ulang"' + (a && a.recommendation === 'perlu_uji_ulang' ? ' selected' : '') + '>Perlu Uji Ulang</option>' +
              '</select></div>' +
              '<div class="field"><label>Catatan Penguji</label><textarea id="pe-notes" maxlength="2000"' + (locked ? ' disabled' : '') + '>' + esc(a ? a.examiner_notes || '' : '') + '</textarea></div>' +
            '</div>' +
            '<div id="pe-error" class="form-alert hidden" style="margin-top:10px"></div>' +
            (!locked && d.session
              ? '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">' +
                '<button type="button" class="btn btn-outline" id="pe-draft">' + icon('download') + ' Simpan Draf</button>' +
                '<button type="button" class="btn btn-teal" id="pe-finalize">' + icon('checkCircle') + (correcting ? ' Finalisasi Ulang (Koreksi)' : ' Finalisasi Penilaian') + '</button>' +
                '</div>'
              : '') +
          '</div>'));

    if (!d.session) {
      const b = document.getElementById('btn-start');
      if (b) b.addEventListener('click', async () => {
        try {
          await api('POST', '/assessments/start', { participant_skill_id: psId });
          toast('Sesi ujian dimulai.', 'success');
          vPenilaianEksekusi(psId);
        } catch (err) { toast(err.message, 'error'); }
      });
      return;
    }

    const readForm = () => {
      const details = [];
      document.querySelectorAll('.comp-score').forEach(inp => {
        if (inp.value === '') return;
        const i = inp.id.replace('cs-', '');
        details.push({
          skill_competency_id: inp.dataset.sc,
          score: Number(inp.value),
          notes: (document.getElementById('cn-' + i) || {}).value || null
        });
      });
      const checklist = Array.from(document.querySelectorAll('.ck-ind:checked')).map(c => c.dataset.ck);
      return {
        details,
        checklist,
        recommendation: val('pe-rec') || null,
        examiner_notes: val('pe-notes') || null
      };
    };

    const updateLive = () => {
      let total = 0;
      PEN.components.forEach((c, i) => {
        const inp = document.getElementById('cs-' + i);
        if (!inp || inp.value === '') return;
        total += (Number(inp.value) / Number(c.max_score)) * Number(c.weight);
      });
      const lt = document.getElementById('live-total');
      if (lt) lt.textContent = fmtNum(total);
    };
    document.querySelectorAll('.comp-score').forEach(inp => inp.addEventListener('input', updateLive));
    updateLive();

    const errBox = document.getElementById('pe-error');
    if (document.getElementById('pe-draft')) {
      document.getElementById('pe-draft').addEventListener('click', async () => {
        errBox.classList.add('hidden');
        try {
          const body = readForm();
          if (!body.details.length) throw new Error('Isi nilai minimal satu komponen.');
          await api('PUT', '/assessments/' + a.id + '/draft', body);
          toast('Draf penilaian tersimpan.', 'success');
          vPenilaianEksekusi(psId);
        } catch (err) { errBox.textContent = err.message; errBox.classList.remove('hidden'); }
      });
      document.getElementById('pe-finalize').addEventListener('click', async () => {
        errBox.classList.add('hidden');
        try {
          const body = readForm();
          if (!body.details.length || body.details.length < PEN.components.length) {
            throw new Error('Semua komponen wajib bernilai sebelum finalisasi.');
          }
          let total = 0;
          PEN.components.forEach(c => {
            const det = body.details.find(x => x.skill_competency_id === c.skill_competency_id);
            if (det) total += (det.score / Number(c.max_score)) * Number(c.weight);
          });
          total = Math.round(total * 100) / 100;
          const ok = await askConfirm('Finalisasi Penilaian',
            'Total skor: ' + fmtNum(total) + '. Setelah difinalisasi, nilai TERKUNCI dan otomatis tersinkron ke akun peserta. Perubahan selanjutnya memerlukan otorisasi koreksi dari Superadmin. Lanjutkan?',
            'Ya, Finalisasi');
          if (!ok) return;
          await api('PUT', '/assessments/' + a.id + '/draft', body);
          const r = await api('POST', '/assessments/' + a.id + '/finalize');
          toast('Penilaian difinalisasi. Total skor ' + fmtNum(r.total_score) + ' (' + STATUS_META[r.final_status].label + ').', 'success');
          vPenilaianEksekusi(psId);
        } catch (err) { errBox.textContent = err.message; errBox.classList.remove('hidden'); }
      });
    }
  } catch (err) {
    renderView('Lembar Penilaian', errorBlock(err.message));
  }
}

async function vHasilUjiPenguji() {
  renderView('Hasil Uji Peserta', loadingBlock(5));
  const F = { q: '', status: '', page: 1 };
  const load = async () => {
    try {
      const d = await api('GET', '/results?q=' + encodeURIComponent(F.q) + '&status=' + encodeURIComponent(F.status) + '&page=' + F.page + '&per_page=10');
      const rows = d.data.map(r =>
        '<tr>' +
          '<td><b>' + esc(r.participant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">NIK ' + esc(r.nik || '-') + '</span></td>' +
          '<td>' + esc(r.skill_name) + '</td>' +
          '<td class="num"><b>' + fmtNum(r.total_score) + '</b></td>' +
          '<td class="num">' + fmtNum(r.passing_standard) + '</td>' +
          '<td>' + badge(r.final_status) + '</td>' +
          '<td>' + (r.correction_count > 0 ? '<span class="badge badge-amber">Koreksi x' + r.correction_count + '</span>' : '<span style="color:var(--muted);font-size:12px">-</span>') + '</td>' +
          '<td>' + fmtD(r.finalized_at) + '</td>' +
          '<td><button type="button" class="btn btn-outline btn-sm" data-id="' + r.id + '">' + icon('eye') + ' Detail</button></td>' +
        '</tr>'
      ).join('');
      renderView('Hasil Uji Peserta',
        '<div class="page-head"><div><h2>Hasil Uji Peserta</h2>' +
          '<div class="sub">Hasil finalisasi penilaian Anda beserta riwayat koreksi. Hasil otomatis tersinkron ke akun peserta.</div></div></div>' +
        '<div class="filter-bar">' +
          '<div class="field grow"><label>Cari Peserta</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Nama / NIK / username"></div>' +
          '<div class="field"><label>Status</label><select id="f-status">' +
            '<option value=""' + (F.status === '' ? ' selected' : '') + '>Semua</option>' +
            '<option value="kompeten"' + (F.status === 'kompeten' ? ' selected' : '') + '>Kompeten</option>' +
            '<option value="belum_kompeten"' + (F.status === 'belum_kompeten' ? ' selected' : '') + '>Belum Kompeten</option>' +
            '<option value="perlu_uji_ulang"' + (F.status === 'perlu_uji_ulang' ? ' selected' : '') + '>Perlu Uji Ulang</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>Skill</th><th class="num">Total</th><th class="num">Standar</th><th>Status</th><th>Koreksi</th><th>Tanggal</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada hasil', 'Hasil muncul setelah Anda memfinalisasi penilaian.')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>' +
        '</div>');
      renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      document.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => openResultDetail(b.dataset.id)));
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
      const sSel = document.getElementById('f-status');
      if (sSel) sSel.addEventListener('change', () => { F.status = sSel.value; F.page = 1; load(); });
    } catch (err) {
      renderView('Hasil Uji Peserta', errorBlock(err.message));
    }
  };
  load();
}

async function openResultDetail(id) {
  openModal({ title: 'Detail Hasil Uji', body: loadingBlock(4), wide: true });
  try {
    const d = await api('GET', '/results/' + encodeURIComponent(id));
    const r = d.result;
    const comps = (d.components || []).map(c =>
      '<tr><td>' + esc(c.competency_name) + '</td><td class="num">' + fmtNum(c.score) + ' / ' + fmtNum(c.max_score) + '</td>' +
      '<td class="num">' + fmtNum(c.weight) + '%</td><td style="max-width:220px">' + esc(c.notes || '-') + '</td></tr>'
    ).join('');
    const corr = (d.corrections || []).map(c =>
      '<li><div><b>' + esc(c.action) + '</b> - ' + esc(c.actor || 'Sistem') + '</div>' +
      '<div style="color:var(--text-2);font-size:12.5px">' + esc(c.description || '') + '</div>' +
      '<div class="when" style="color:var(--muted);font-size:11.5px">' + fmtDT(c.created_at) + '</div></li>'
    ).join('');
    qs('#modal-body').innerHTML =
      '<dl class="dl">' +
        '<dt>Peserta</dt><dd>' + esc(r.participant_name) + '</dd>' +
        '<dt>Skill</dt><dd>' + esc(r.skill_name) + '</dd>' +
        '<dt>Total Skor</dt><dd><b>' + fmtNum(r.total_score) + '</b> (standar ' + fmtNum(r.passing_standard) + ')</dd>' +
        '<dt>Status</dt><dd>' + badge(r.final_status) + '</dd>' +
        '<dt>Penguji</dt><dd>' + esc(r.examiner_name || '-') + '</dd>' +
        '<dt>Difinalisasi</dt><dd>' + fmtDT(r.finalized_at) + '</dd>' +
        '<dt>Kunci</dt><dd>' + (r.is_locked ? '<span class="badge badge-red">Terkunci</span>' : '<span class="badge badge-amber">Terbuka untuk koreksi</span>') + '</dd>' +
        '<dt>Catatan Penguji</dt><dd style="font-weight:500">' + esc(r.examiner_notes || '-') + '</dd>' +
      '</dl>' +
      (comps ? '<div style="font-weight:700;color:var(--navy);margin:14px 0 8px">Rincian per Komponen</div>' +
        '<div class="table-wrap"><table class="data" style="min-width:0"><thead><tr><th>Komponen</th><th class="num">Skor</th><th class="num">Bobot</th><th>Catatan</th></tr></thead><tbody>' + comps + '</tbody></table></div>' : '') +
      (corr ? '<div style="font-weight:700;color:var(--navy);margin:14px 0 8px">Riwayat Koreksi / Finalisasi</div><ul class="activity-list">' + corr + '</ul>' : '');
  } catch (err) {
    qs('#modal-body').innerHTML = errorBlock(err.message);
  }
}

/* ==========================================================================
   HALAMAN SUPERADMIN
   ========================================================================== */
async function vAdminDashboard() {
  renderView('Dashboard Eksekutif', loadingBlock(7));
  try {
    const d = await api('GET', '/dashboard/me');
    const t = d.totals;
    const activity = (d.recent_activity || []).map(r =>
      '<li><span class="dot"></span><div><div>' + esc(r.description || r.action) + '</div>' +
      '<div class="when">' + esc(r.actor ? r.actor : 'Sistem') + ' - ' + fmtDT(r.created_at) + '</div></div></li>'
    ).join('');

    renderView('Dashboard Eksekutif',
      '<div class="page-head"><div><h2>Dashboard Eksekutif</h2>' +
        '<div class="sub">Dinas Kesehatan Kabupaten Kutai Kartanegara - Pemantauan Uji Keterampilan SDM Kesehatan</div></div>' +
        '<div class="page-actions"><a class="btn btn-primary" href="#/laporan">' + icon('report') + ' Lihat Laporan</a></div></div>' +

      '<div class="stat-grid">' +
        '<div class="stat-card"><div class="ico">' + icon('users') + '</div><div class="val">' + t.peserta_aktif + '</div><div class="lbl">Peserta Aktif</div></div>' +
        '<div class="stat-card accent-teal"><div class="ico">' + icon('user') + '</div><div class="val">' + t.penguji_aktif + '</div><div class="lbl">Penguji Aktif</div></div>' +
        '<div class="stat-card"><div class="ico">' + icon('list') + '</div><div class="val">' + t.skill_aktif + '</div><div class="lbl">Skill Aktif</div></div>' +
        '<div class="stat-card accent-green"><div class="ico">' + icon('checkCircle') + '</div><div class="val">' + t.kompeten + '</div><div class="lbl">Kompeten</div></div>' +
        '<div class="stat-card accent-red"><div class="ico">' + icon('alert') + '</div><div class="val">' + t.belum_kompeten + '</div><div class="lbl">Belum Kompeten</div></div>' +
        '<div class="stat-card accent-amber"><div class="ico">' + icon('clock') + '</div><div class="val">' + t.perlu_uji_ulang + '</div><div class="lbl">Perlu Uji Ulang</div></div>' +
        '<div class="stat-card"><div class="ico">' + icon('chart') + '</div><div class="val">' + fmtNum(t.rata_rata_skor) + '</div><div class="lbl">Rata-rata Skor</div></div>' +
        '<div class="stat-card accent-teal"><div class="ico">' + icon('clipboard') + '</div><div class="val">' + d.completion + '%</div><div class="lbl">Penyelesaian Penugasan</div>' +
        '<div class="progress" style="margin-top:8px"><span style="width:' + d.completion + '%"></span></div></div>' +
      '</div>' +

      '<div class="dash-grid">' +
        '<div>' +
          '<div class="card"><div class="card-title">' + icon('chart') + ' Rata-rata Skor per Unit Tujuan</div>' +
            '<div class="chart-box"><canvas id="ch-unit"></canvas></div></div>' +
          '<div class="card"><div class="card-title">' + icon('chart') + ' Tren Ujian 6 Bulan Terakhir</div>' +
            '<div class="chart-box"><canvas id="ch-month"></canvas></div></div>' +
          '<div class="card"><div class="card-title">' + icon('chart') + ' Kelulusan per Skill (Top 10)</div>' +
            '<div class="chart-box"><canvas id="ch-skill"></canvas></div></div>' +
        '</div>' +
        '<div>' +
          '<div class="card"><div class="card-title">' + icon('award') + ' Distribusi Hasil</div>' +
            '<div class="chart-box"><canvas id="ch-dist"></canvas></div></div>' +
          '<div class="card"><div class="card-title">' + icon('clock') + ' Aktivitas Terbaru</div>' +
            '<ul class="activity-list">' + (activity || '<li><span class="dot" style="background:var(--muted)"></span><div>Belum ada aktivitas</div></li>') + '</ul>' +
          '</div>' +
        '</div>' +
      '</div>');

    const unitLabels = d.charts.per_unit.map(x => x.unit);
    makeChart('ch-unit', {
      type: 'bar',
      data: { labels: unitLabels, datasets: [
        { label: 'Rata-rata Skor', data: d.charts.per_unit.map(x => Number(x.rata_skor)), backgroundColor: '#19376D', borderRadius: 6 },
        { label: 'Kompeten', data: d.charts.per_unit.map(x => x.kompeten), backgroundColor: '#0D9488', borderRadius: 6 }
      ] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true } } }
    });
    makeChart('ch-month', {
      type: 'line',
      data: { labels: d.charts.monthly.map(x => x.bulan), datasets: [
        { label: 'Total Ujian', data: d.charts.monthly.map(x => x.total), borderColor: '#19376D', backgroundColor: 'rgba(25,55,109,.12)', fill: true, tension: .35 },
        { label: 'Kompeten', data: d.charts.monthly.map(x => x.kompeten), borderColor: '#0D9488', backgroundColor: 'rgba(13,148,136,.12)', fill: true, tension: .35 }
      ] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
    makeChart('ch-skill', {
      type: 'bar',
      data: { labels: d.charts.per_skill.map(x => x.skill), datasets: [
        { label: 'Ujian', data: d.charts.per_skill.map(x => x.total), backgroundColor: '#2563EB', borderRadius: 6 },
        { label: 'Kompeten', data: d.charts.per_skill.map(x => x.kompeten), backgroundColor: '#2DD4BF', borderRadius: 6 }
      ] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
    makeChart('ch-dist', {
      type: 'doughnut',
      data: { labels: ['Kompeten', 'Belum Kompeten', 'Perlu Uji Ulang'],
        datasets: [{ data: [t.kompeten, t.belum_kompeten, t.perlu_uji_ulang], backgroundColor: ['#16A34A', '#DC2626', '#D97706'], borderWidth: 2, borderColor: '#fff' }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    });
  } catch (err) {
    renderView('Dashboard Eksekutif', errorBlock(err.message));
  }
}

/* ----------------------------- Manajemen Akun ------------------------------ */
const AK = { tab: 'peserta', q: '', page: 1 };

async function vAkun() {
  renderView('Manajemen Akun', loadingBlock(5));
  const F = AK;
  const load = async () => {
    try {
      const d = await api('GET', '/accounts?role=' + F.tab + '&q=' + encodeURIComponent(F.q) + '&page=' + F.page + '&per_page=10');
      const rows = d.data.map(r =>
        '<tr>' +
          '<td><b>' + esc(r.full_name) + '</b></td>' +
          '<td>' + esc(r.username) + '</td>' +
          '<td>' + esc(r.email || '-') + '</td>' +
          '<td>' + (r.skill_count === null ? '-' : r.skill_count + ' skill') + '</td>' +
          '<td>' + (r.is_active ? badge('aktif') : badge('nonaktif')) + '</td>' +
          '<td>' + (r.must_change_password ? '<span class="badge badge-amber">Wajib Ganti Sandi</span>' : '<span style="color:var(--muted);font-size:12px">-</span>') + '</td>' +
          '<td>' + fmtD(r.last_login_at) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-edit="' + r.id + '" data-u="' + esc(JSON.stringify({ id: r.id, full_name: r.full_name, email: r.email, is_active: r.is_active })) + '" aria-label="Ubah akun">' + icon('edit') + '</button> ' +
            '<button type="button" class="btn btn-outline btn-sm" data-reset="' + r.id + '" data-name="' + esc(r.username) + '" title="Reset kata sandi">' + icon('key') + '</button> ' +
            '<button type="button" class="btn btn-ghost-danger btn-sm" data-del="' + r.id + '" data-name="' + esc(r.username) + '" aria-label="Hapus akun ' + esc(r.username) + '">' + icon('trash') + '</button>' +
          '</td>' +
        '</tr>'
      ).join('');
      const tabBtn = t => '<button type="button" class="' + (F.tab === t ? 'active' : '') + '" data-tab="' + t + '">' + ROLE_LABEL[t] + '</button>';
      renderView('Manajemen Akun',
        '<div class="page-head"><div><h2>Manajemen Akun</h2>' +
          '<div class="sub">Buat, ubah, reset kata sandi, nonaktifkan, dan hapus akun untuk ketiga peran. Kata sandi sementara hanya ditampilkan sekali.</div></div>' +
          '<div class="page-actions"><button type="button" class="btn btn-primary" id="ak-add">' + icon('plus') + ' Buat Akun ' + ROLE_LABEL[F.tab] + '</button></div></div>' +
        '<div class="tabs">' + tabBtn('peserta') + tabBtn('penguji') + tabBtn('superadmin') + '</div>' +
        '<div class="filter-bar"><div class="field grow"><label>Cari</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Nama / username / email"></div></div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Nama</th><th>Username</th><th>Email</th><th>Skill</th><th>Status</th><th>Kata Sandi</th><th>Login Terakhir</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada akun pada peran ini', 'Klik tombol Buat Akun untuk menambahkan.')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>' +
        '</div>');
      renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { F.tab = b.dataset.tab; F.page = 1; load(); }));
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
      qs('#ak-add').addEventListener('click', () => openAccountCreate(F.tab));
      document.querySelectorAll('button[data-edit]').forEach(b =>
        b.addEventListener('click', () => openAccountEdit(JSON.parse(b.dataset.u))));
      document.querySelectorAll('button[data-reset]').forEach(b =>
        b.addEventListener('click', () => openAccountReset(b.dataset.reset, b.dataset.name)));
      document.querySelectorAll('button[data-del]').forEach(b =>
        b.addEventListener('click', () => openAccountDelete(b.dataset.del, b.dataset.name)));
    } catch (err) {
      renderView('Manajemen Akun', errorBlock(err.message));
    }
  };
  load();
}

function showTempPassword(uname, temp) {
  openModal({
    title: 'Kata Sandi Sementara',
    noDismiss: true,
    body:
      '<div class="banner warn">' + icon('alert') + '<div><b>Simpan sekarang - hanya ditampilkan sekali.</b> ' +
      'Beri kata sandi ini kepada pengguna. Akun wajib mengganti kata sandi saat login pertama.</div></div>' +
      '<dl class="dl"><dt>Username</dt><dd>' + esc(uname) + '</dd>' +
      '<dt>Kata Sandi Sementara</dt><dd style="font-family:monospace;font-size:16px">' + esc(temp) + '</dd></dl>',
    footer: '<button type="button" class="btn btn-primary" id="tp-ok">Saya Sudah Menyimpannya</button>',
    onOpen() { qs('#tp-ok').addEventListener('click', closeModal); }
  });
}

function openAccountCreate(role) {
  const needNip = role !== 'superadmin';
  openModal({
    title: 'Buat Akun ' + ROLE_LABEL[role],
    body:
      '<div class="field"><label>Username <span class="req">*</span></label><input type="text" id="ac-username" maxlength="40">' +
        '<div class="form-hint">4-40 karakter: huruf kecil, angka, titik, underscore, strip.</div></div>' +
      '<div class="field"><label>Nama Lengkap <span class="req">*</span></label><input type="text" id="ac-name" maxlength="150"></div>' +
      '<div class="field"><label>Email</label><input type="email" id="ac-email" maxlength="150"></div>' +
      (needNip ? '<div class="field"><label>NIP (opsional)</label><input type="text" id="ac-nip" maxlength="18" inputmode="numeric"></div>' : ''),
    footer:
      '<button type="button" class="btn btn-outline" id="ac-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="ac-save">' + icon('check') + ' Buat Akun</button>',
    onOpen() {
      qs('#ac-cancel').addEventListener('click', closeModal);
      qs('#ac-save').addEventListener('click', async () => {
        const body = { role_code: role, username: val('ac-username'), full_name: val('ac-name'), email: val('ac-email') || null };
        if (needNip) body.employee_no = val('ac-nip') || null;
        try {
          const r = await api('POST', '/accounts', body);
          closeModal();
          showTempPassword(r.user.username, r.temp_password);
          vAkun();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

function openAccountEdit(u) {
  openModal({
    title: 'Ubah Akun: ' + u.full_name,
    body:
      '<div class="field"><label>Nama Lengkap <span class="req">*</span></label><input type="text" id="ae-name" maxlength="150" value="' + esc(u.full_name) + '"></div>' +
      '<div class="field"><label>Email</label><input type="email" id="ae-email" maxlength="150" value="' + esc(u.email || '') + '"></div>' +
      '<div class="field"><label>Status Akun</label><select id="ae-active">' +
        '<option value="true"' + (u.is_active ? ' selected' : '') + '>Aktif</option>' +
        '<option value="false"' + (!u.is_active ? ' selected' : '') + '>Nonaktif</option></select></div>',
    footer:
      '<button type="button" class="btn btn-outline" id="ae-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="ae-save">' + icon('check') + ' Simpan</button>',
    onOpen() {
      qs('#ae-cancel').addEventListener('click', closeModal);
      qs('#ae-save').addEventListener('click', async () => {
        try {
          await api('PUT', '/accounts/' + u.id, {
            full_name: val('ae-name'), email: val('ae-email') || null, is_active: val('ae-active') === 'true'
          });
          closeModal();
          toast('Akun diperbarui.', 'success');
          vAkun();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

async function openAccountReset(id, uname) {
  const ok = await askConfirm('Reset Kata Sandi',
    'Reset kata sandi akun "' + uname + '"? Sesi aktif pengguna akan berakhir dan mereka wajib mengganti kata sandi saat login berikutnya.',
    'Ya, Reset');
  if (!ok) return;
  try {
    const r = await api('POST', '/accounts/' + id + '/reset-password');
    showTempPassword(uname, r.temp_password);
  } catch (err) { toast(err.message, 'error'); }
}

async function openAccountDelete(id, uname) {
  const ok = await askConfirm('Hapus Akun',
    'Hapus akun "' + uname + '"? Jika akun memiliki riwayat ujian, akun akan dinonaktifkan secara lunak (soft delete) agar data historis tetap utuh.',
    'Ya, Hapus', true);
  if (!ok) return;
  try {
    const r = await api('DELETE', '/accounts/' + id);
    toast(r.note || 'Akun dihapus.', 'success');
    vAkun();
  } catch (err) { toast(err.message, 'error'); }
}

/* ---------------------------- Master Data Skill ---------------------------- */
const MS = { q: '', page: 1 };

async function vMasterSkill() {
  renderView('Master Data Skill', loadingBlock(5));
  const F = MS;
  const load = async () => {
    try {
      const d = await api('GET', '/skills?q=' + encodeURIComponent(F.q) + '&page=' + F.page + '&per_page=10');
      const rows = d.data.map(r =>
        '<tr>' +
          '<td><b>' + esc(r.name) + '</b>' + (r.code ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.code) + '</span>' : '') + '</td>' +
          '<td>' + esc(r.category || '-') + '</td>' +
          '<td style="max-width:240px">' + esc(r.description || '-') + '</td>' +
          '<td class="num">' + fmtNum(r.passing_standard) + '</td>' +
          '<td><span class="chip ' + (Number(r.weight_total) === 100 ? 'ok' : 'bad') + '">' + fmtNum(r.weight_total) + '%</span></td>' +
          '<td class="num">' + r.component_count + '</td>' +
          '<td>' + (r.is_active ? badge('aktif') : badge('nonaktif')) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-comp="' + r.id + '" data-name="' + esc(r.name) + '">' + icon('list') + ' Komponen</button> ' +
            '<button type="button" class="btn btn-outline btn-sm" data-edit="' + r.id + '" aria-label="Ubah skill">' + icon('edit') + '</button> ' +
            '<button type="button" class="btn btn-ghost-danger btn-sm" data-del="' + r.id + '" data-name="' + esc(r.name) + '" aria-label="Hapus skill ' + esc(r.name) + '">' + icon('trash') + '</button>' +
          '</td>' +
        '</tr>'
      ).join('');
      renderView('Master Data Skill',
        '<div class="page-head"><div><h2>Master Data Skill</h2>' +
          '<div class="sub">Daftar skill uji keterampilan. Kelola komponen kompetensi beserta bobot (total wajib 100%) dan standar kelulusan per skill.</div></div>' +
          '<div class="page-actions"><button type="button" class="btn btn-primary" id="ms-add">' + icon('plus') + ' Tambah Skill</button></div></div>' +
        '<div class="filter-bar"><div class="field grow"><label>Cari</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Nama / kode skill"></div></div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Skill</th><th>Kategori</th><th>Deskripsi</th><th class="num">Standar</th><th>Total Bobot</th><th class="num">Komponen</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada skill', 'Tambahkan skill pertama untuk memulai.')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>' +
        '</div>');
      renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
      qs('#ms-add').addEventListener('click', () => openSkillForm(null));
      document.querySelectorAll('button[data-edit]').forEach(b => b.addEventListener('click', () => openSkillForm(b.dataset.edit)));
      document.querySelectorAll('button[data-del]').forEach(b =>
        b.addEventListener('click', async () => {
          const ok = await askConfirm('Hapus Skill', 'Hapus skill "' + b.dataset.name + '"? Skill dengan riwayat ujian akan dinonaktifkan secara lunak.', 'Ya, Hapus', true);
          if (!ok) return;
          try { const r = await api('DELETE', '/skills/' + b.dataset.del); toast(r.note || 'Skill dihapus.', 'success'); load(); }
          catch (err) { toast(err.message, 'error'); }
        }));
      document.querySelectorAll('button[data-comp]').forEach(b =>
        b.addEventListener('click', () => openSkillComponents(b.dataset.comp, b.dataset.name)));
    } catch (err) {
      renderView('Master Data Skill', errorBlock(err.message));
    }
  };
  load();
}

async function openSkillForm(id) {
  let skill = null;
  if (id) skill = (await api('GET', '/skills/' + id)).skill;
  openModal({
    title: id ? 'Ubah Skill' : 'Tambah Skill',
    body:
      '<div class="form-grid">' +
      '<div class="field full"><label>Nama Skill <span class="req">*</span></label><input type="text" id="sk-name" maxlength="150" value="' + esc(skill ? skill.name : '') + '"></div>' +
      '<div class="field"><label>Kode (opsional)</label><input type="text" id="sk-code" maxlength="40" value="' + esc(skill ? skill.code || '' : '') + '"></div>' +
      '<div class="field"><label>Kategori</label><input type="text" id="sk-category" maxlength="80" placeholder="Contoh: Keperawatan, Kesehatan Lingkungan" value="' + esc(skill ? skill.category || '' : '') + '"></div>' +
      '<div class="field"><label>Standar Kelulusan (0-100)</label><input type="number" id="sk-pass" min="0" max="100" step="0.01" value="' + (skill ? skill.passing_standard : 75) + '"></div>' +
      (id ? '<div class="field"><label>Status</label><select id="sk-active"><option value="true"' + (skill.is_active ? ' selected' : '') + '>Aktif</option><option value="false"' + (!skill.is_active ? ' selected' : '') + '>Nonaktif</option></select></div>' : '') +
      '<div class="field full"><label>Deskripsi</label><textarea id="sk-desc" maxlength="2000">' + esc(skill ? skill.description || '' : '') + '</textarea></div>' +
      '</div>',
    footer:
      '<button type="button" class="btn btn-outline" id="sk-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="sk-save">' + icon('check') + ' Simpan</button>',
    onOpen() {
      qs('#sk-cancel').addEventListener('click', closeModal);
      qs('#sk-save').addEventListener('click', async () => {
        const body = {
          name: val('sk-name'), code: val('sk-code') || null, category: val('sk-category') || null,
          description: val('sk-desc') || null, passing_standard: val('sk-pass') || 75
        };
        if (id) body.is_active = val('sk-active') === 'true';
        try {
          if (id) await api('PUT', '/skills/' + id, body);
          else await api('POST', '/skills', body);
          closeModal();
          toast('Skill tersimpan.', 'success');
          vMasterSkill();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

async function openSkillComponents(skillId, skillName) {
  openModal({ title: 'Komponen Kompetensi: ' + skillName, body: loadingBlock(4), wide: true });
  const load = async () => {
    try {
      const d = await api('GET', '/skills/' + skillId);
      const comps = await api('GET', '/competencies?per_page=100');
      const avail = comps.data.filter(c => !d.components.some(x => x.competency_id === c.id));
      const rows = d.components.map(c =>
        '<tr>' +
          '<td><b>' + esc(c.competency_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + (c.indicator_count || 0) + ' indikator</span></td>' +
          '<td><input type="number" class="cw-in" id="cw-' + c.id + '" min="0.01" max="100" step="0.01" value="' + c.weight + '" style="width:90px"></td>' +
          '<td><input type="number" class="cm-in" id="cm-' + c.id + '" min="0.01" step="0.01" value="' + c.max_score + '" style="width:90px"></td>' +
          '<td><input type="number" class="co-in" id="co-' + c.id + '" min="1" step="1" value="' + c.order_no + '" style="width:70px"></td>' +
          '<td><button type="button" class="btn btn-ghost-danger btn-sm" data-cdel="' + c.id + '" aria-label="Hapus komponen kompetensi">' + icon('trash') + '</button></td>' +
        '</tr>'
      ).join('');
      const sum = d.components.reduce((s, c) => s + Number(c.weight), 0);
      qs('#modal-body').innerHTML =
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">' +
          '<span class="chip ' + (Math.round(sum) === 100 ? 'ok' : 'bad') + '">Total bobot: ' + fmtNum(sum) + '%</span>' +
          '<span style="font-size:12.5px;color:var(--muted)">Total bobot semua komponen wajib tepat 100% sebelum skill dapat digunakan dalam penilaian.</span>' +
        '</div>' +
        (d.components.length
          ? '<div class="table-wrap"><table class="data" style="min-width:0"><thead><tr><th>Kompetensi</th><th>Bobot (%)</th><th>Nilai Maks</th><th>Urutan</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
            '<div style="margin-top:12px"><button type="button" class="btn btn-primary btn-sm" id="cw-save">' + icon('check') + ' Simpan Perubahan Bobot</button></div>'
          : emptyBlock('Belum ada komponen kompetensi')) +
        '<div style="font-weight:700;color:var(--navy);margin:18px 0 8px">Tambah Komponen</div>' +
        (avail.length
          ? '<div class="form-grid">' +
            '<div class="field full"><label>Kompetensi</label><select id="cw-new">' +
              avail.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select></div>' +
            '<div class="field"><label>Bobot (%)</label><input type="number" id="cw-neww" min="0.01" max="100" step="0.01" value="20"></div>' +
            '<div class="field"><label>Nilai Maks</label><input type="number" id="cw-newm" min="0.01" step="0.01" value="100"></div>' +
            '</div><div style="margin-top:10px"><button type="button" class="btn btn-teal btn-sm" id="cw-add">' + icon('plus') + ' Tambah Komponen</button></div>'
          : '<div class="form-hint">Semua kompetensi master sudah menjadi komponen skill ini, atau belum ada kompetensi master. Buat dahulu di menu Master Kompetensi.</div>');
      document.querySelectorAll('button[data-cdel]').forEach(b =>
        b.addEventListener('click', async () => {
          try {
            const r = await api('DELETE', '/skill-competencies/' + b.dataset.cdel);
            toast('Komponen dihapus. Total bobot kini ' + fmtNum(r.weight_total) + '%.', 'success');
            load();
          } catch (err) { toast(err.message, 'error'); }
        }));
      const saveBtn = document.getElementById('cw-save');
      if (saveBtn) saveBtn.addEventListener('click', async () => {
        try {
          let last = null;
          for (const c of d.components) {
            last = await api('PUT', '/skill-competencies/' + c.id, {
              weight: val('cw-' + c.id), max_score: val('cm-' + c.id), order_no: val('co-' + c.id)
            });
          }
          toast(last && last.warning ? 'Tersimpan. ' + last.warning : 'Bobot komponen tersimpan.', last && last.warning ? 'warn' : 'success');
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
      const addBtn = document.getElementById('cw-add');
      if (addBtn) addBtn.addEventListener('click', async () => {
        try {
          const r = await api('POST', '/skills/' + skillId + '/competencies', {
            competency_id: val('cw-new'), weight: val('cw-neww'), max_score: val('cw-newm')
          });
          toast(r.warning ? 'Komponen ditambahkan. ' + r.warning : 'Komponen ditambahkan.', r.warning ? 'warn' : 'success');
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
    } catch (err) {
      qs('#modal-body').innerHTML = errorBlock(err.message);
    }
  };
  load();
}

/* --------------------------- Master Kompetensi ----------------------------- */
const MK = { q: '', page: 1 };

async function vMasterKompetensi() {
  renderView('Master Data Kompetensi', loadingBlock(5));
  const F = MK;
  const load = async () => {
    try {
      const d = await api('GET', '/competencies?q=' + encodeURIComponent(F.q) + '&page=' + F.page + '&per_page=10');
      const rows = d.data.map(r =>
        '<tr>' +
          '<td><b>' + esc(r.name) + '</b>' + (r.code ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.code) + '</span>' : '') + '</td>' +
          '<td style="max-width:300px">' + esc(r.description || '-') + '</td>' +
          '<td class="num">' + r.indicator_count + '</td>' +
          '<td class="num">' + r.skill_count + '</td>' +
          '<td>' + (r.is_active ? badge('aktif') : badge('nonaktif')) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-ind="' + r.id + '" data-name="' + esc(r.name) + '">' + icon('list') + ' Indikator</button> ' +
            '<button type="button" class="btn btn-outline btn-sm" data-edit="' + r.id + '" aria-label="Ubah kompetensi">' + icon('edit') + '</button> ' +
            '<button type="button" class="btn btn-ghost-danger btn-sm" data-del="' + r.id + '" data-name="' + esc(r.name) + '" aria-label="Hapus kompetensi ' + esc(r.name) + '">' + icon('trash') + '</button>' +
          '</td>' +
        '</tr>'
      ).join('');
      renderView('Master Data Kompetensi',
        '<div class="page-head"><div><h2>Master Data Kompetensi</h2>' +
          '<div class="sub">Kompetensi dasar yang menjadi komponen penilaian skill, lengkap dengan indikator (checklist langkah) dan standar penilaian.</div></div>' +
          '<div class="page-actions"><button type="button" class="btn btn-primary" id="mk-add">' + icon('plus') + ' Tambah Kompetensi</button></div></div>' +
        '<div class="filter-bar"><div class="field grow"><label>Cari</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Nama / kode kompetensi"></div></div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Kompetensi</th><th>Deskripsi</th><th class="num">Indikator</th><th class="num">Dipakai di Skill</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada kompetensi', 'Tambahkan kompetensi pertama untuk memulai.')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>' +
        '</div>');
      renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
      qs('#mk-add').addEventListener('click', () => openCompForm(null));
      document.querySelectorAll('button[data-edit]').forEach(b => b.addEventListener('click', () => openCompForm(b.dataset.edit)));
      document.querySelectorAll('button[data-ind]').forEach(b => b.addEventListener('click', () => openIndicators(b.dataset.ind, b.dataset.name)));
      document.querySelectorAll('button[data-del]').forEach(b =>
        b.addEventListener('click', async () => {
          const ok = await askConfirm('Hapus Kompetensi', 'Hapus kompetensi "' + b.dataset.name + '"? Kompetensi yang sudah dipakai akan dinonaktifkan secara lunak.', 'Ya, Hapus', true);
          if (!ok) return;
          try { const r = await api('DELETE', '/competencies/' + b.dataset.del); toast(r.note || 'Kompetensi dihapus.', 'success'); load(); }
          catch (err) { toast(err.message, 'error'); }
        }));
    } catch (err) {
      renderView('Master Data Kompetensi', errorBlock(err.message));
    }
  };
  load();
}

async function openCompForm(id) {
  let comp = null;
  if (id) comp = (await api('GET', '/competencies/' + id)).competency;
  openModal({
    title: id ? 'Ubah Kompetensi' : 'Tambah Kompetensi',
    body:
      '<div class="field"><label>Nama Kompetensi <span class="req">*</span></label><input type="text" id="cp-name" maxlength="150" value="' + esc(comp ? comp.name : '') + '"></div>' +
      '<div class="field"><label>Kode (opsional)</label><input type="text" id="cp-code" maxlength="40" value="' + esc(comp ? comp.code || '' : '') + '"></div>' +
      '<div class="field"><label>Deskripsi</label><textarea id="cp-desc" maxlength="2000">' + esc(comp ? comp.description || '' : '') + '</textarea></div>' +
      (id ? '<div class="field"><label>Status</label><select id="cp-active"><option value="true"' + (comp.is_active ? ' selected' : '') + '>Aktif</option><option value="false"' + (!comp.is_active ? ' selected' : '') + '>Nonaktif</option></select></div>' : ''),
    footer:
      '<button type="button" class="btn btn-outline" id="cp-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="cp-save">' + icon('check') + ' Simpan</button>',
    onOpen() {
      qs('#cp-cancel').addEventListener('click', closeModal);
      qs('#cp-save').addEventListener('click', async () => {
        const body = { name: val('cp-name'), code: val('cp-code') || null, description: val('cp-desc') || null };
        if (id) body.is_active = val('cp-active') === 'true';
        try {
          if (id) await api('PUT', '/competencies/' + id, body);
          else await api('POST', '/competencies', body);
          closeModal();
          toast('Kompetensi tersimpan.', 'success');
          vMasterKompetensi();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

async function openIndicators(compId, compName) {
  openModal({ title: 'Indikator: ' + compName, body: loadingBlock(4), wide: true });
  const load = async () => {
    try {
      const d = await api('GET', '/competencies/' + compId);
      const rows = d.indicators.map(i =>
        '<tr>' +
          '<td><b>' + esc(i.name) + '</b>' + (i.expected ? '<br><span style="font-size:11.5px;color:var(--muted)">Standar: ' + esc(i.expected) + '</span>' : '') + '</td>' +
          '<td class="num">' + i.order_no + '</td>' +
          '<td style="white-space:nowrap"><button type="button" class="btn btn-outline btn-sm" data-iedit="' + i.id + '" data-i="' + esc(JSON.stringify(i)) + '" aria-label="Ubah indikator">' + icon('edit') + '</button> ' +
          '<button type="button" class="btn btn-ghost-danger btn-sm" data-idel="' + i.id + '" aria-label="Hapus indikator">' + icon('trash') + '</button></td>' +
        '</tr>'
      ).join('');
      qs('#modal-body').innerHTML =
        (d.indicators.length
          ? '<div class="table-wrap"><table class="data" style="min-width:0"><thead><tr><th>Indikator</th><th class="num">Urutan</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : emptyBlock('Belum ada indikator', 'Tambahkan langkah-langkah yang dinilai pada kompetensi ini.')) +
        '<div style="font-weight:700;color:var(--navy);margin:18px 0 8px">Tambah Indikator</div>' +
        '<div class="field"><label>Nama Indikator <span class="req">*</span></label><input type="text" id="in-name" maxlength="500"></div>' +
        '<div class="field"><label>Standar / Kriteria (opsional)</label><input type="text" id="in-expected" maxlength="1000"></div>' +
        '<div style="margin-top:8px"><button type="button" class="btn btn-teal btn-sm" id="in-add">' + icon('plus') + ' Tambah Indikator</button></div>';
      qs('#in-add').addEventListener('click', async () => {
        if (!val('in-name')) { toast('Nama indikator wajib diisi.', 'warn'); return; }
        try {
          await api('POST', '/competencies/' + compId + '/indicators', { name: val('in-name'), expected: val('in-expected') || null });
          toast('Indikator ditambahkan.', 'success');
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
      document.querySelectorAll('button[data-idel]').forEach(b =>
        b.addEventListener('click', async () => {
          const ok = await askConfirm('Hapus Indikator', 'Hapus indikator ini dari kompetensi?', 'Ya, Hapus', true);
          if (!ok) return;
          try { await api('DELETE', '/indicators/' + b.dataset.idel); toast('Indikator dihapus.', 'success'); load(); }
          catch (err) { toast(err.message, 'error'); }
        }));
      document.querySelectorAll('button[data-iedit]').forEach(b =>
        b.addEventListener('click', () => {
          const i = JSON.parse(b.dataset.i);
          openModal({
            title: 'Ubah Indikator',
            body:
              '<div class="field"><label>Nama Indikator <span class="req">*</span></label><input type="text" id="ine-name" maxlength="500" value="' + esc(i.name) + '"></div>' +
              '<div class="field"><label>Standar / Kriteria</label><input type="text" id="ine-expected" maxlength="1000" value="' + esc(i.expected || '') + '"></div>' +
              '<div class="field"><label>Urutan</label><input type="number" id="ine-order" min="1" step="1" value="' + i.order_no + '"></div>',
            footer:
              '<button type="button" class="btn btn-outline" id="ine-cancel">Batal</button>' +
              '<button type="button" class="btn btn-primary" id="ine-save">Simpan</button>',
            onOpen() {
              qs('#ine-cancel').addEventListener('click', closeModal);
              qs('#ine-save').addEventListener('click', async () => {
                try {
                  await api('PUT', '/indicators/' + i.id, { name: val('ine-name'), expected: val('ine-expected') || null, order_no: val('ine-order') });
                  closeModal();
                  toast('Indikator diperbarui.', 'success');
                  load();
                } catch (err) { toast(err.message, 'error'); }
              });
            }
          });
        }));
    } catch (err) {
      qs('#modal-body').innerHTML = errorBlock(err.message);
    }
  };
  load();
}

/* ----------------------------- Manajemen Ujian ----------------------------- */
const MU = { tab: 'penugasan', q: '', page: 1 };

async function vManajemenUjian() {
  renderView('Manajemen Ujian', loadingBlock(6));
  const F = MU;
  const load = async () => {
    try {
      const tabBtn = t => '<button type="button" class="' + (F.tab === t ? 'active' : '') + '" data-tab="' + t + '">' +
        ({ penugasan: 'Penugasan Penguji', jadwal: 'Jadwal & Pemantauan', koreksi: 'Otorisasi Koreksi' }[t]) + '</button>';

      let bodyHtml = '';
      if (F.tab === 'penugasan') {
        const d = await api('GET', '/exams/assignments?q=' + encodeURIComponent(F.q) + '&page=' + F.page + '&per_page=10');
        const rows = d.data.map(r =>
          '<tr><td><b>' + esc(r.examiner_name) + '</b></td>' +
          '<td><b>' + esc(r.participant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.participant_username) + '</span></td>' +
          '<td class="num">' + r.skill_count + '</td>' +
          '<td>' + fmtD(r.created_at) + '</td>' +
          '<td><button type="button" class="btn btn-ghost-danger btn-sm" data-del="' + r.id + '">' + icon('trash') + ' Hapus</button></td></tr>'
        ).join('');
        bodyHtml =
          '<div class="page-actions" style="margin-bottom:14px"><button type="button" class="btn btn-primary" id="mu-add">' + icon('plus') + ' Tugaskan Peserta ke Penguji</button></div>' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Penguji</th><th>Peserta</th><th class="num">Skill Dinilai</th><th>Ditugaskan</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada penugasan', 'Tugaskan peserta kepada penguji agar penguji dapat menetapkan skill dan menilai.')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>';
        setTimeout(() => {
          renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
          qs('#mu-add').addEventListener('click', () => openAssignmentCreate());
          document.querySelectorAll('button[data-del]').forEach(b =>
            b.addEventListener('click', async () => {
              const ok = await askConfirm('Hapus Penugasan', 'Hapus penugasan ini? Hanya penugasan tanpa aktivitas ujian yang dapat dihapus.', 'Ya, Hapus', true);
              if (!ok) return;
              try { await api('DELETE', '/exams/assignments/' + b.dataset.del); toast('Penugasan dihapus.', 'success'); load(); }
              catch (err) { toast(err.message, 'error'); }
            }));
        }, 0);
      } else if (F.tab === 'jadwal') {
        const d = await api('GET', '/exams/schedules?q=' + encodeURIComponent(F.q) + '&page=' + F.page + '&per_page=10');
        const rows = d.data.map(r =>
          '<tr><td><b>' + fmtD(r.scheduled_date) + '</b>' + (r.scheduled_time ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(String(r.scheduled_time).slice(0, 5)) + '</span>' : '') + '</td>' +
          '<td><b>' + esc(r.participant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">NIK ' + esc(r.nik || '-') + '</span></td>' +
          '<td>' + esc(r.skill_name) + '</td>' +
          '<td>' + esc(r.examiner_name || '-') + '</td>' +
          '<td>' + esc(r.location || '-') + '</td>' +
          '<td>' + badge(r.schedule_status) + '</td>' +
          '<td>' + badge(r.skill_status) + '</td>' +
          '<td class="num">' + r.session_count + '</td>' +
          '<td><button type="button" class="btn btn-outline btn-sm" data-edit="' + r.id + '" data-s="' + esc(JSON.stringify({ id: r.id, date: r.scheduled_date, time: r.scheduled_time ? String(r.scheduled_time).slice(0, 5) : '', location: r.location || '', status: r.schedule_status, notes: r.notes || '' })) + '" aria-label="Ubah jadwal">' + icon('edit') + '</button></td></tr>'
        ).join('');
        bodyHtml =
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Jadwal</th><th>Peserta</th><th>Skill</th><th>Penguji</th><th>Lokasi</th><th>Status Jadwal</th><th>Status Ujian</th><th class="num">Sesi</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada jadwal ujian')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>';
        setTimeout(() => {
          renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
          document.querySelectorAll('button[data-edit]').forEach(b => b.addEventListener('click', () => openScheduleEdit(JSON.parse(b.dataset.s))));
        }, 0);
      } else {
        const d = await api('GET', '/results?page=' + F.page + '&per_page=10');
        const lockable = d.data.filter(r => r.is_locked);
        const rows = lockable.map(r =>
          '<tr><td><b>' + esc(r.participant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">NIK ' + esc(r.nik || '-') + '</span></td>' +
          '<td>' + esc(r.skill_name) + '</td>' +
          '<td class="num"><b>' + fmtNum(r.total_score) + '</b></td>' +
          '<td>' + badge(r.final_status) + '</td>' +
          '<td class="num">' + r.correction_count + '</td>' +
          '<td>' + fmtD(r.finalized_at) + '</td>' +
          '<td>' + (r.correction_authorized
            ? '<span class="badge badge-amber">Menunggu Koreksi Penguji</span>'
            : '<button type="button" class="btn btn-warn btn-sm" data-auth="' + r.id + '" data-name="' + esc(r.participant_name + ' - ' + r.skill_name) + '">' + icon('unlock') + ' Izinkan Koreksi</button>') + '</td></tr>'
        ).join('');
        bodyHtml =
          '<div class="banner info">' + icon('unlock') + '<div>Hasil ujian yang sudah difinalisasi terkunci. Superadmin dapat mengizinkan koreksi dengan alasan resmi; penguji kemudian dapat mengubah dan memfinalisasi ulang. Seluruh proses tercatat di Audit Log.</div></div>' +
          (lockable.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>Skill</th><th class="num">Skor</th><th>Status</th><th class="num">Koreksi ke-</th><th>Difinalisasi</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Tidak ada hasil terkunci di halaman ini')) +
          '<div class="table-foot"><div></div><div id="pager"></div></div>';
        setTimeout(() => {
          renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
          document.querySelectorAll('button[data-auth]').forEach(b => b.addEventListener('click', () => openCorrectionAuth(b.dataset.auth, b.dataset.name)));
        }, 0);
      }

      renderView('Manajemen Ujian',
        '<div class="page-head"><div><h2>Manajemen Ujian</h2>' +
          '<div class="sub">Penugasan penguji-peserta, jadwal & pemantauan ujian, serta otorisasi koreksi nilai.</div></div></div>' +
        '<div class="tabs">' + tabBtn('penugasan') + tabBtn('jadwal') + tabBtn('koreksi') + '</div>' +
        '<div class="filter-bar"><div class="field grow"><label>Cari</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Cari nama peserta / penguji / skill"></div></div>' +
        '<div class="card">' + bodyHtml + '</div>');

      document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { F.tab = b.dataset.tab; F.page = 1; load(); }));
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
    } catch (err) {
      renderView('Manajemen Ujian', errorBlock(err.message));
    }
  };
  load();
}

async function openAssignmentCreate() {
  const opts = await api('GET', '/exams/options');
  openModal({
    title: 'Tugaskan Peserta ke Penguji',
    body:
      '<div class="field"><label>Penguji <span class="req">*</span></label><select id="as-exam">' +
        '<option value="">- Pilih penguji -</option>' +
        opts.examiners.map(e => '<option value="' + e.id + '">' + esc(e.full_name) + (e.specialization ? ' (' + esc(e.specialization) + ')' : '') + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label>Peserta <span class="req">*</span></label><select id="as-part">' +
        '<option value="">- Pilih peserta -</option>' +
        opts.participants.map(p => '<option value="' + p.id + '">' + esc(p.full_name) + (p.work_unit ? ' - ' + esc(p.work_unit) : '') + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label>Catatan Penugasan</label><textarea id="as-notes" maxlength="500"></textarea></div>',
    footer:
      '<button type="button" class="btn btn-outline" id="as-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="as-save">' + icon('check') + ' Simpan Penugasan</button>',
    onOpen() {
      qs('#as-cancel').addEventListener('click', closeModal);
      qs('#as-save').addEventListener('click', async () => {
        if (!val('as-exam') || !val('as-part')) { toast('Pilih penguji dan peserta.', 'warn'); return; }
        try {
          await api('POST', '/exams/assignments', { examiner_id: val('as-exam'), participant_id: val('as-part'), notes: val('as-notes') || null });
          closeModal();
          toast('Penugasan tersimpan.', 'success');
          vManajemenUjian();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

function openScheduleEdit(s) {
  openModal({
    title: 'Ubah Jadwal Ujian',
    body:
      '<div class="form-grid">' +
      '<div class="field"><label>Tanggal</label><input type="date" id="se-date" value="' + esc(s.date) + '"></div>' +
      '<div class="field"><label>Jam</label><input type="time" id="se-time" value="' + esc(s.time) + '"></div>' +
      '<div class="field full"><label>Lokasi</label><input type="text" id="se-location" maxlength="150" value="' + esc(s.location) + '"></div>' +
      '<div class="field"><label>Status Jadwal</label><select id="se-status">' +
        ['terjadwal', 'berlangsung', 'selesai', 'dibatalkan'].map(x =>
          '<option value="' + x + '"' + (s.status === x ? ' selected' : '') + '>' + STATUS_META[x].label + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label>Catatan</label><input type="text" id="se-notes" maxlength="500" value="' + esc(s.notes) + '"></div>' +
      '</div>',
    footer:
      '<button type="button" class="btn btn-outline" id="se-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="se-save">' + icon('check') + ' Simpan</button>',
    onOpen() {
      qs('#se-cancel').addEventListener('click', closeModal);
      qs('#se-save').addEventListener('click', async () => {
        try {
          await api('PUT', '/exams/schedules/' + s.id, {
            scheduled_date: val('se-date'), scheduled_time: val('se-time') || null,
            location: val('se-location') || null, status: val('se-status'), notes: val('se-notes') || null
          });
          closeModal();
          toast('Jadwal diperbarui.', 'success');
          vManajemenUjian();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

function openCorrectionAuth(resultId, name) {
  openModal({
    title: 'Otorisasi Koreksi: ' + name,
    body:
      '<div class="banner warn">' + icon('alert') + '<div>Otorisasi koreksi membuka kunci hasil ujian sehingga penguji dapat mengubah nilai dan memfinalisasi ulang. Tuliskan alasan resmi (minimal 10 karakter) yang akan tercatat permanen di Audit Log.</div></div>' +
      '<div class="field"><label>Alasan Koreksi <span class="req">*</span></label><textarea id="ca-reason" maxlength="1000" placeholder="Contoh: Terdapat kesalahan input skor komponen Persiapan Alat pada berita acara..."></textarea></div>',
    footer:
      '<button type="button" class="btn btn-outline" id="ca-cancel">Batal</button>' +
      '<button type="button" class="btn btn-warn" id="ca-save">' + icon('unlock') + ' Izinkan Koreksi</button>',
    onOpen() {
      qs('#ca-cancel').addEventListener('click', closeModal);
      qs('#ca-save').addEventListener('click', async () => {
        if (val('ca-reason').length < 10) { toast('Alasan koreksi minimal 10 karakter.', 'warn'); return; }
        try {
          await api('POST', '/exams/results/' + resultId + '/authorize-correction', { reason: val('ca-reason') });
          closeModal();
          toast('Koreksi diotorisasi. Penguji kini dapat mengubah nilai.', 'success');
          vManajemenUjian();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  });
}

/* ---------------------------- Manajemen Hasil ------------------------------ */
const MH = { q: '', status: '', skill_id: '', unit: '', page: 1 };

async function vManajemenHasil() {
  renderView('Manajemen Hasil Ujian', loadingBlock(6));
  try {
    const skills = await api('GET', '/skills?per_page=100');
    const F = MH;
    const load = async () => {
      try {
        const qsStr = 'q=' + encodeURIComponent(F.q) + '&status=' + encodeURIComponent(F.status) +
          '&skill_id=' + encodeURIComponent(F.skill_id) + '&unit=' + encodeURIComponent(F.unit) + '&page=' + F.page + '&per_page=10';
        const d = await api('GET', '/results?' + qsStr);
        const rows = d.data.map(r =>
          '<tr>' +
            '<td><b>' + esc(r.participant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">NIK ' + esc(r.nik || '-') + ' | ' + esc(r.work_unit || '-') + '</span></td>' +
            '<td>' + esc(r.skill_name) + '</td>' +
            '<td>' + esc(r.examiner_name || '-') + '</td>' +
            '<td class="num"><b>' + fmtNum(r.total_score) + '</b></td>' +
            '<td class="num">' + fmtNum(r.passing_standard) + '</td>' +
            '<td>' + badge(r.final_status) + '</td>' +
            '<td>' + (r.correction_count > 0 ? '<span class="badge badge-amber">x' + r.correction_count + '</span>' : '<span style="color:var(--muted);font-size:12px">-</span>') + '</td>' +
            '<td>' + fmtD(r.finalized_at) + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button type="button" class="btn btn-outline btn-sm" data-id="' + r.id + '">' + icon('eye') + '</button> ' +
              (r.is_locked && !r.correction_authorized
                ? '<button type="button" class="btn btn-warn btn-sm" data-auth="' + r.id + '" data-name="' + esc(r.participant_name + ' - ' + r.skill_name) + '">' + icon('unlock') + '</button>'
                : '') +
            '</td>' +
          '</tr>'
        ).join('');
        renderView('Manajemen Hasil Ujian',
          '<div class="page-head"><div><h2>Manajemen Hasil Ujian</h2>' +
            '<div class="sub">Seluruh hasil uji keterampilan. Unduh/ekspor dalam format Excel, CSV, PDF, atau cetak langsung.</div></div>' +
            '<div class="page-actions">' +
              '<button type="button" class="btn btn-outline" id="mh-xlsx">' + icon('download') + ' Excel</button>' +
              '<button type="button" class="btn btn-outline" id="mh-csv">' + icon('download') + ' CSV</button>' +
              '<button type="button" class="btn btn-outline" id="mh-pdf">' + icon('download') + ' PDF</button>' +
              '<button type="button" class="btn btn-outline" id="mh-print">' + icon('printer') + ' Cetak</button>' +
            '</div></div>' +
          '<div class="filter-bar">' +
            '<div class="field grow"><label>Cari</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Nama / NIK / username"></div>' +
            '<div class="field"><label>Skill</label><select id="f-skill"><option value="">Semua</option>' +
              skills.data.map(s => '<option value="' + s.id + '"' + (F.skill_id === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select></div>' +
            '<div class="field"><label>Status</label><select id="f-status">' +
              '<option value="">Semua</option>' +
              ['kompeten', 'belum_kompeten', 'perlu_uji_ulang'].map(x => '<option value="' + x + '"' + (F.status === x ? ' selected' : '') + '>' + STATUS_META[x].label + '</option>').join('') + '</select></div>' +
            '<div class="field"><label>Unit Tujuan</label><input type="text" id="f-unit" value="' + esc(F.unit) + '" placeholder="Kata kunci unit"></div>' +
          '</div>' +
          '<div class="card">' +
            (d.data.length
              ? '<div class="table-wrap"><table class="data"><thead><tr><th>Peserta</th><th>Skill</th><th>Penguji</th><th class="num">Total</th><th class="num">Standar</th><th>Status</th><th>Koreksi</th><th>Tanggal</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
              : emptyBlock('Belum ada hasil ujian')) +
            '<div class="table-foot"><div></div><div id="pager"></div></div>' +
          '</div>');
        renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
        document.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => openResultDetail(b.dataset.id)));
        document.querySelectorAll('button[data-auth]').forEach(b => b.addEventListener('click', () => openCorrectionAuth(b.dataset.auth, b.dataset.name)));
        const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(fn[0], fn[1]); };
        const qIn = document.getElementById('f-q');
        if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
        document.getElementById('f-skill').addEventListener('change', e => { F.skill_id = e.target.value; F.page = 1; load(); });
        document.getElementById('f-status').addEventListener('change', e => { F.status = e.target.value; F.page = 1; load(); });
        const uIn = document.getElementById('f-unit');
        if (uIn) uIn.addEventListener('input', debounce(() => { F.unit = uIn.value.trim(); F.page = 1; load(); }, 400));
        qs('#mh-xlsx').addEventListener('click', () => exportResultsFile('xlsx', F));
        qs('#mh-csv').addEventListener('click', () => exportResultsFile('csv', F));
        qs('#mh-pdf').addEventListener('click', () => printResults(F));
        qs('#mh-print').addEventListener('click', () => printResults(F));
      } catch (err) {
        renderView('Manajemen Hasil Ujian', errorBlock(err.message));
      }
    };
    load();
  } catch (err) {
    renderView('Manajemen Hasil Ujian', errorBlock(err.message));
  }
}

function resultsFilterQs(F) {
  return 'q=' + encodeURIComponent(F.q) + '&status=' + encodeURIComponent(F.status) +
    '&skill_id=' + encodeURIComponent(F.skill_id) + '&unit=' + encodeURIComponent(F.unit);
}

async function exportResultsFile(format, F) {
  try {
    toast('Menyiapkan berkas ekspor...', 'info');
    await downloadFile('/results/export?format=' + format + '&' + resultsFilterQs(F), 'hasil-ujian.' + format);
    toast('Berkas berhasil diunduh.', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

async function printResults(F) {
  try {
    const d = await api('GET', '/results?' + resultsFilterQs(F) + '&per_page=50');
    const columns = [
      { key: 'peserta', label: 'Peserta' }, { key: 'nik', label: 'NIK' }, { key: 'unit', label: 'Unit Tujuan' },
      { key: 'skill', label: 'Skill' }, { key: 'penguji', label: 'Penguji' }, { key: 'skor', label: 'Total' },
      { key: 'standar', label: 'Standar' }, { key: 'status', label: 'Status' }, { key: 'tanggal', label: 'Tanggal' }
    ];
    const rows = d.data.map(r => ({
      peserta: r.participant_name, nik: r.nik || '-', unit: r.work_unit || '-', skill: r.skill_name,
      penguji: r.examiner_name || '-', skor: fmtNum(r.total_score), standar: fmtNum(r.passing_standard),
      status: STATUS_META[r.final_status] ? STATUS_META[r.final_status].label : r.final_status,
      tanggal: fmtD(r.finalized_at)
    }));
    printTable('Daftar Hasil Uji Keterampilan', rows.length + ' data (maks 50 per halaman) - gunakan filter untuk data lain', columns, rows);
  } catch (err) { toast(err.message, 'error'); }
}

/* ------------------------------ Laporan 8 jenis ----------------------------- */
const REPORT_CARDS = [
  { type: 'k1', title: 'Rekapitulasi Peserta per Unit Tujuan', desc: 'Distribusi peserta, kelulusan, dan rata-rata skor per unit tujuan.' },
  { type: 'k2', title: 'Rekapitulasi Hasil per Profesi', desc: 'Distribusi hasil ujian per profesi SDM kesehatan.' },
  { type: 'k3', title: 'Rekapitulasi Kompetensi per Skill', desc: 'Tingkat kompetensi per skill beserta standar kelulusannya.' },
  { type: 'k4', title: 'Rekapitulasi per Penguji', desc: 'Aktivitas penilaian tiap penguji beserta rata-rata skor.' },
  { type: 'k5', title: 'Daftar Belum Kompeten', desc: 'Peserta dengan status Belum Kompeten untuk tindak lanjut.' },
  { type: 'k6', title: 'Daftar Perlu Uji Ulang', desc: 'Peserta yang direkomendasikan mengikuti uji ulang.' },
  { type: 'k7', title: 'Jadwal & Pelaksanaan Ujian', desc: 'Monitoring seluruh jadwal dan status pelaksanaan ujian.' },
  { type: 'k8', title: 'Statistik Kelulusan per Bulan', desc: 'Tren kelulusan bulanan untuk evaluasi berkala.' }
];

function vLaporan() {
  const cards = REPORT_CARDS.map(r =>
    '<div class="report-card" data-type="' + r.type + '">' +
      '<div class="ico">' + icon('report', 22) + '</div>' +
      '<div class="t">' + esc(r.title) + '</div>' +
      '<div class="d">' + esc(r.desc) + '</div>' +
    '</div>'
  ).join('');
  renderView('Laporan & Rekapitulasi',
    '<div class="page-head"><div><h2>Laporan & Rekapitulasi</h2>' +
      '<div class="sub">8 jenis laporan resmi. Setiap laporan dapat diekspor ke Excel, CSV, PDF, atau dicetak.</div></div></div>' +
    '<div class="report-grid">' + cards + '</div>');
  document.querySelectorAll('.report-card').forEach(c =>
    c.addEventListener('click', () => { location.hash = '#/laporan/' + c.dataset.type; }));
}

async function vLaporanDetail(type) {
  const meta = REPORT_CARDS.find(r => r.type === type);
  if (!meta) { location.hash = '#/laporan'; return; }
  renderView(meta.title, loadingBlock(6));
  try {
    const info = await api('GET', '/reports');
    const reportMeta = (info.reports || []).find(r => r.type === type);
    const hasDate = reportMeta && reportMeta.date_filter;
    const F = { date_from: '', date_to: '' };

    const load = async () => {
      const qstr = 'type=' + type +
        (hasDate ? '&date_from=' + encodeURIComponent(F.date_from) + '&date_to=' + encodeURIComponent(F.date_to) : '');
      const d = await api('GET', '/reports/view?' + qstr);
      const rows = d.rows.map(r => '<tr>' + d.columns.map(c => '<td>' + esc(r[c.key] === null || r[c.key] === undefined ? '-' : r[c.key]) + '</td>').join('') + '</tr>').join('');
      const head = d.columns.map(c => '<th>' + esc(c.label) + '</th>').join('');
      renderView(meta.title,
        '<div class="page-head"><div style="display:flex;align-items:center;gap:10px">' +
          '<a class="btn btn-outline btn-sm" href="#/laporan">' + icon('back') + ' Kembali</a>' +
          '<div><h2>' + esc(d.title) + '</h2><div class="sub">' + d.rows.length + ' baris data</div></div></div>' +
          '<div class="page-actions">' +
            '<button type="button" class="btn btn-outline" id="rp-xlsx">' + icon('download') + ' Excel</button>' +
            '<button type="button" class="btn btn-outline" id="rp-csv">' + icon('download') + ' CSV</button>' +
            '<button type="button" class="btn btn-outline" id="rp-pdf">' + icon('download') + ' PDF</button>' +
            '<button type="button" class="btn btn-outline" id="rp-print">' + icon('printer') + ' Cetak</button>' +
          '</div></div>' +
        (hasDate
          ? '<div class="filter-bar">' +
            '<div class="field"><label>Tanggal Mulai</label><input type="date" id="rp-from" value="' + esc(F.date_from) + '"></div>' +
            '<div class="field"><label>Tanggal Akhir</label><input type="date" id="rp-to" value="' + esc(F.date_to) + '"></div>' +
            '<div class="field"><button type="button" class="btn btn-primary" id="rp-apply" style="margin-top:20px">Terapkan</button></div>' +
          '</div>' : '') +
        '<div class="card">' +
          (d.rows.length
            ? '<div class="table-wrap"><table class="data"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada data untuk laporan ini')) +
        '</div>');
      qs('#rp-xlsx').addEventListener('click', () => exportReportFile(type, 'xlsx', qstr));
      qs('#rp-csv').addEventListener('click', () => exportReportFile(type, 'csv', qstr));
      qs('#rp-pdf').addEventListener('click', () => printReportTable(d));
      qs('#rp-print').addEventListener('click', () => printReportTable(d));
      if (hasDate) {
        qs('#rp-apply').addEventListener('click', () => { F.date_from = val('rp-from'); F.date_to = val('rp-to'); load(); });
      }
      window.__lastReport = d;
    };
    await load();
  } catch (err) {
    renderView(meta.title, errorBlock(err.message));
  }
}

async function exportReportFile(type, format, qstr) {
  try {
    toast('Menyiapkan berkas ekspor...', 'info');
    await downloadFile('/reports/export?type=' + type + '&format=' + format + '&' + qstr.replace('type=' + type + '&', ''), 'laporan-' + type + '.' + format);
    toast('Berkas berhasil diunduh.', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

function printReportTable(d) {
  const rows = d.rows.map(r => {
    const o = {};
    d.columns.forEach(c => { o[c.key] = r[c.key] === null || r[c.key] === undefined ? '-' : r[c.key]; });
    return o;
  });
  printTable(d.title, d.rows.length + ' baris data - Dinas Kesehatan Kabupaten Kutai Kartanegara', d.columns, rows);
}

/* --------------------------------- Audit Log ------------------------------- */
const AL = { q: '', role: '', action: '', date_from: '', date_to: '', page: 1 };

async function vAuditLog() {
  renderView('Audit Log', loadingBlock(6));
  try {
    const acts = await api('GET', '/audit-logs/actions');
    const F = AL;
    const load = async () => {
      try {
        const qstr = 'q=' + encodeURIComponent(F.q) + '&role=' + encodeURIComponent(F.role) + '&action=' + encodeURIComponent(F.action) +
          '&date_from=' + encodeURIComponent(F.date_from) + '&date_to=' + encodeURIComponent(F.date_to) + '&page=' + F.page + '&per_page=20';
        const d = await api('GET', '/audit-logs?' + qstr);
        const rows = d.data.map(r =>
          '<tr>' +
            '<td style="white-space:nowrap">' + fmtDT(r.created_at) + '</td>' +
            '<td><b>' + esc(r.actor_name || 'Sistem') + '</b>' + (r.username ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.username) + '</span>' : '') + '</td>' +
            '<td>' + esc(r.role || '-') + '</td>' +
            '<td><span class="badge badge-navy">' + esc(r.action) + '</span></td>' +
            '<td style="max-width:320px">' + esc(r.description || '-') + '</td>' +
            '<td>' + esc(r.ip_address || '-') + '</td>' +
            '<td><button type="button" class="btn btn-outline btn-sm" data-log="' + r.id + '" data-l="' + esc(JSON.stringify(r)) + '">' + icon('eye') + '</button></td>' +
          '</tr>'
        ).join('');
        renderView('Audit Log',
          '<div class="page-head"><div><h2>Audit Log</h2>' +
            '<div class="sub">Jejak audit seluruh aktivitas penting: login, pembuatan akun, perubahan biodata, penugasan, penilaian, finalisasi, koreksi, ekspor, dan perubahan hak akses. Hanya Superadmin yang dapat mengakses halaman ini.</div></div></div>' +
          '<div class="filter-bar">' +
            '<div class="field grow"><label>Cari</label><input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Deskripsi / nama pengguna"></div>' +
            '<div class="field"><label>Peran</label><select id="f-role"><option value="">Semua</option>' +
              ['peserta', 'penguji', 'superadmin'].map(x => '<option value="' + x + '"' + (F.role === x ? ' selected' : '') + '>' + ROLE_LABEL[x] + '</option>').join('') + '</select></div>' +
            '<div class="field"><label>Aksi</label><select id="f-action"><option value="">Semua</option>' +
              acts.data.map(a => '<option value="' + esc(a.action) + '"' + (F.action === a.action ? ' selected' : '') + '>' + esc(a.action) + ' (' + a.c + ')</option>').join('') + '</select></div>' +
            '<div class="field"><label>Dari</label><input type="date" id="f-from" value="' + esc(F.date_from) + '"></div>' +
            '<div class="field"><label>Sampai</label><input type="date" id="f-to" value="' + esc(F.date_to) + '"></div>' +
            '<div class="field"><button type="button" class="btn btn-primary" id="f-apply" style="margin-top:20px">Terapkan</button></div>' +
          '</div>' +
          '<div class="card">' +
            (d.data.length
              ? '<div class="table-wrap"><table class="data"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Peran</th><th>Aksi</th><th>Deskripsi</th><th>IP</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
              : emptyBlock('Belum ada aktivitas tercatat')) +
            '<div class="table-foot"><div></div><div id="pager"></div></div>' +
          '</div>');
        renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
        document.querySelectorAll('button[data-log]').forEach(b =>
          b.addEventListener('click', () => openAuditDetail(JSON.parse(b.dataset.l))));
        const qIn = document.getElementById('f-q');
        if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
        document.getElementById('f-role').addEventListener('change', e => { F.role = e.target.value; F.page = 1; load(); });
        document.getElementById('f-action').addEventListener('change', e => { F.action = e.target.value; F.page = 1; load(); });
        qs('#f-apply').addEventListener('click', () => {
          F.date_from = val('f-from'); F.date_to = val('f-to'); F.page = 1; load();
        });
      } catch (err) {
        renderView('Audit Log', errorBlock(err.message));
      }
    };
    load();
  } catch (err) {
    renderView('Audit Log', errorBlock(err.message));
  }
}

function openAuditDetail(l) {
  const json = obj => obj ? '<div class="json-box">' + esc(JSON.stringify(obj, null, 2)) + '</div>' : '<i style="color:var(--muted)">Tidak ada.</i>';
  openModal({
    title: 'Detail Audit Log #' + l.id,
    body:
      '<dl class="dl">' +
        '<dt>Waktu</dt><dd>' + fmtDT(l.created_at) + '</dd>' +
        '<dt>Pengguna</dt><dd>' + esc(l.actor_name || 'Sistem') + (l.username ? ' (' + esc(l.username) + ')' : '') + '</dd>' +
        '<dt>Peran</dt><dd>' + esc(l.role || '-') + '</dd>' +
        '<dt>Aksi</dt><dd>' + esc(l.action) + '</dd>' +
        '<dt>Entitas</dt><dd>' + esc((l.entity_type || '-') + (l.entity_id ? ' #' + l.entity_id : '')) + '</dd>' +
        '<dt>IP Address</dt><dd>' + esc(l.ip_address || '-') + '</dd>' +
        '<dt>User Agent</dt><dd style="font-weight:500;font-size:12px">' + esc(l.user_agent || '-') + '</dd>' +
        '<dt>Deskripsi</dt><dd style="font-weight:500">' + esc(l.description || '-') + '</dd>' +
      '</dl>' +
      '<div style="font-weight:700;color:var(--navy);margin:14px 0 8px">Data Lama</div>' + json(l.old_values) +
      '<div style="font-weight:700;color:var(--navy);margin:14px 0 8px">Data Baru</div>' + json(l.new_values)
  });
}

/* ==========================================================================
   PROFIL PELAMAR (fitur baru)
   - Superadmin: menambah, mengubah, menghapus, mengunggah foto, pratinjau.
   - Penguji: hanya melihat (read-only).
   - Akun peserta tidak memiliki menu maupun akses (route + API terkunci,
     validasi peran dijalankan kembali DI DALAM database).
   ========================================================================== */
const PP = { q: '', profession: '', formation: '', unit: '', page: 1, filters: null };

const RELIGION_OPTS = ['Islam', 'Kristen Protestan', 'Kristen Katolik', 'Hindu', 'Buddha', 'Khonghucu'];
const MARITAL_OPTS = ['Belum Menikah', 'Menikah', 'Cerai Hidup', 'Cerai Mati'];
const EDU_OPTS = ['SMA/SMK', 'D1', 'D2', 'D3', 'D4', 'S1', 'Profesi', 'S2', 'S3'];

/* Foto pelamar: gambar asli (data: URL hasil hydrasi) atau placeholder yang jelas.
   Rasio pasfoto 4x6 cm (2:3) dipertahankan dengan aspect-ratio + object-fit cover. */
function applicantPhotoHtml(url, name, cls) {
  if (url) {
    return '<span class="' + cls + '"><img src="' + esc(url) + '" alt="Foto ' + esc(name || '') +
      '" onerror="this.closest(\'.applicant-photo, .apt-photo\').classList.add(\'no-img\'); this.remove()"></span>';
  }
  return '<span class="' + cls + ' applicant-photo-empty">' +
    '<svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>' +
    '</svg>' +
    '<span class="ph-label">Foto Belum Ada</span></span>';
}

function applicantFullName(r) {
  return (r.full_name || '-') + (r.academic_title ? ', ' + r.academic_title : '');
}

function applicantCards(rows) {
  return '<div class="applicant-grid">' + rows.map(r =>
    '<article class="applicant-card" data-apt="' + esc(r.id) + '" tabindex="0" role="button" ' +
      'aria-label="Buka profil ' + esc(r.full_name) + '">' +
      applicantPhotoHtml(r.photo_url, r.full_name, 'applicant-photo') +
      '<div class="applicant-body">' +
        '<div class="applicant-name" title="' + esc(applicantFullName(r)) + '">' + esc(r.full_name) + '</div>' +
        (r.academic_title ? '<div class="applicant-gelar">' + esc(r.academic_title) + '</div>' : '') +
        '<div class="applicant-prof">' + icon('award', 13) + ' ' + esc(r.profession || r.health_worker_type || '-') + '</div>' +
        '<div class="applicant-formasi">' + icon('clipboard', 13) + ' ' +
          (r.formation_code ? '<b>' + esc(r.formation_code) + '</b>' + (r.formation_name ? ' - ' + esc(r.formation_name) : '') : esc(r.formation_name || '-')) +
        '</div>' +
        '<div class="applicant-unit">' + icon('building', 13) + ' ' + esc(r.placement_unit || '-') + '</div>' +
        '<div class="applicant-open">' + icon('eye', 13) + ' Lihat Profil</div>' +
      '</div>' +
    '</article>'
  ).join('') + '</div>';
}

function applicantDl(pairs) {
  return '<dl class="dl">' + pairs.map(pr =>
    '<dt>' + pr[0] + '</dt><dd>' + (pr[1] === null || pr[1] === undefined || pr[1] === '' ? '-' : pr[1]) + '</dd>'
  ).join('') + '</dl>';
}

/* Profil lengkap dikelompokkan: A. Identitas, B. Pendidikan, C. Profesi,
   D. Pendaftaran. Data kosong ditampilkan "-". Dipakai oleh popup detail
   dan pratinjau sebelum simpan. */
function applicantDetailHtml(p, photoUrl) {
  const genderText = p.gender === 'L' ? 'Laki-laki' : p.gender === 'P' ? 'Perempuan' : '';
  const sec = (t, inner) =>
    '<div class="apt-sec"><div class="apt-sec-title">' + t + '</div>' + inner + '</div>';
  return '<div class="apt-head">' +
      applicantPhotoHtml(photoUrl, p.full_name, 'apt-photo') +
      '<div class="apt-idbox">' +
        '<div class="apt-name">' + esc(applicantFullName(p)) + '</div>' +
        '<div class="apt-sub">' + esc(p.profession || p.health_worker_type || 'Profesi belum diisi') +
          (p.position ? ' - ' + esc(p.position) : '') + '</div>' +
        '<div class="apt-chips">' +
          (p.formation_code ? '<span class="badge badge-navy">Formasi ' + esc(p.formation_code) + '</span>' : '') +
          (p.placement_unit ? '<span class="badge badge-teal">' + esc(p.placement_unit) + '</span>' : '') +
          (p.registration_number ? '<span class="badge badge-gray">Reg. ' + esc(p.registration_number) + '</span>' : '') +
        '</div>' +
      '</div>' +
    '</div>' +
    sec('A. Identitas &amp; Biodata', applicantDl([
      ['Nama Lengkap', esc(p.full_name)],
      ['Gelar Akademik/Profesi', esc(p.academic_title)],
      ['NIK', esc(p.nik)],
      ['Tempat Lahir', esc(p.place_of_birth)],
      ['Tanggal Lahir', fmtD(p.date_of_birth)],
      ['Jenis Kelamin', esc(genderText)],
      ['Agama', esc(p.religion)],
      ['Status Perkawinan', esc(p.marital_status)],
      ['Alamat Lengkap', esc(p.address)],
      ['Nomor HP/WhatsApp', esc(p.phone)],
      ['Email', esc(p.email)]
    ])) +
    sec('B. Pendidikan', applicantDl([
      ['Pendidikan Terakhir', esc(p.last_education)],
      ['Institusi Pendidikan', esc(p.education_institution)],
      ['Program Studi', esc(p.study_program)],
      ['Tahun Lulus', p.graduation_year === null || p.graduation_year === undefined ? '' : esc(p.graduation_year)],
      ['IPK', p.gpa === null || p.gpa === undefined ? '' : fmtNum(p.gpa)]
    ])) +
    sec('C. Informasi Profesi', applicantDl([
      ['Jenis Tenaga (Medis/Kesehatan)', esc(p.health_worker_type)],
      ['Profesi', esc(p.profession)],
      ['Jabatan', esc(p.position)],
      ['Nomor STR', esc(p.str_number)],
      ['Masa Berlaku STR', fmtD(p.str_expiry)],
      ['Pengalaman Kerja', esc(p.work_experience)],
      ['Riwayat Pelatihan &amp; Sertifikasi', esc(p.training_history)],
      ['Kompetensi / Keahlian', esc(p.competencies)]
    ])) +
    sec('D. Informasi Pendaftaran', applicantDl([
      ['Kode Formasi', esc(p.formation_code)],
      ['Nama Formasi', esc(p.formation_name)],
      ['Unit Penempatan', esc(p.placement_unit)],
      ['Nomor Registrasi', esc(p.registration_number)],
      ['Informasi Tambahan', esc(p.additional_info)]
    ]));
}

async function vProfilPelamar() {
  renderView('Profil Pelamar', loadingBlock(8));
  const F = PP;
  const isSa = S.user.role === 'superadmin';
  const load = async () => {
    try {
      if (!F.filters) {
        F.filters = await api('GET', '/applicants/options');
      }
      const qstr = 'q=' + encodeURIComponent(F.q) +
        '&profession=' + encodeURIComponent(F.profession) +
        '&formation=' + encodeURIComponent(F.formation) +
        '&unit=' + encodeURIComponent(F.unit) +
        '&page=' + F.page + '&per_page=12';
      const d = await api('GET', '/applicants?' + qstr);

      const opt = (list, cur, getV, getL) => (list || []).map(x => {
        const v = getV ? getV(x) : x, l = getL ? getL(x) : x;
        return '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' + esc(l) + '</option>';
      }).join('');
      const fRows = F.filters && F.filters.formations ? F.filters.formations : [];

      renderView('Profil Pelamar',
        '<div class="page-head"><div><h2>Profil Pelamar</h2>' +
          '<div class="sub">Biodata lengkap pelamar yang diinput oleh Superadmin' +
          (isSa ? '. Anda dapat menambah, mengubah, menghapus, dan mengunggah foto pelamar.' : '. Data bersifat read-only dan hanya dapat Anda lihat.') + '</div></div>' +
          (isSa ? '<div class="page-actions">' +
            '<button type="button" class="btn btn-outline" id="pp-photozip">' + icon('camera') + ' Foto Massal (ZIP)</button>' +
            '<button type="button" class="btn btn-outline" id="pp-import">' + icon('report') + ' Upload Massal CSV</button>' +
            '<button type="button" class="btn btn-primary" id="pp-add">' + icon('plus') + ' Tambah Profil Pelamar</button>' +
            '</div>' : '') +
        '</div>' +
        '<div class="filter-bar">' +
          '<div class="field grow"><label>Cari Nama / NIK / Profesi / Kode Formasi / Unit</label>' +
            '<input type="text" id="f-q" value="' + esc(F.q) + '" placeholder="Ketik untuk mencari..."></div>' +
          '<div class="field"><label>Profesi</label><select id="f-prof"><option value="">Semua</option>' +
            opt(F.filters && F.filters.professions, F.profession) + '</select></div>' +
          '<div class="field"><label>Formasi</label><select id="f-form"><option value="">Semua</option>' +
            opt(fRows, F.formation, x => x.code || '', x => (x.code ? x.code + (x.name ? ' - ' + x.name : '') : (x.name || ''))) + '</select></div>' +
          '<div class="field"><label>Unit Penempatan</label><select id="f-unit"><option value="">Semua</option>' +
            opt(F.filters && F.filters.units, F.unit) + '</select></div>' +
          '<div class="field"><button type="button" class="btn btn-outline" id="f-reset" style="margin-top:20px">Reset</button></div>' +
        '</div>' +
        (d.data.length
          ? applicantCards(d.data)
          : '<div class="card">' + emptyBlock(
              'Belum ada profil pelamar yang cocok',
              isSa ? 'Klik "Tambah Profil Pelamar" untuk menginput data, atau sesuaikan pencarian/filter.'
                   : 'Profil pelamar akan muncul setelah Superadmin menginputkannya, atau sesuaikan pencarian/filter.') + '</div>') +
        (d.total > d.per_page ? '<div class="card" style="margin-top:14px"><div class="table-foot"><div></div><div id="pager"></div></div></div>' : ''));

      renderPager('pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      document.querySelectorAll('[data-apt]').forEach(c => {
        c.addEventListener('click', () => openApplicantDetail(c.dataset.apt));
        c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openApplicantDetail(c.dataset.apt); } });
      });
      const qIn = document.getElementById('f-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
      const bindSel = (id2, key) => {
        const el = document.getElementById(id2);
        if (el) el.addEventListener('change', () => { F[key] = el.value; F.page = 1; load(); });
      };
      bindSel('f-prof', 'profession'); bindSel('f-form', 'formation'); bindSel('f-unit', 'unit');
      const rBtn = document.getElementById('f-reset');
      if (rBtn) rBtn.addEventListener('click', () => {
        F.q = ''; F.profession = ''; F.formation = ''; F.unit = ''; F.page = 1; load();
      });
      const addBtn = document.getElementById('pp-add');
      if (addBtn) addBtn.addEventListener('click', () => openApplicantForm(null));
      const impBtn = document.getElementById('pp-import');
      if (impBtn) impBtn.addEventListener('click', () => openApplicantImport());
      const zipBtn = document.getElementById('pp-photozip');
      if (zipBtn) zipBtn.addEventListener('click', () => openApplicantPhotoZip());
    } catch (err) {
      renderView('Profil Pelamar', errorBlock(err.message));
    }
  };
  load();
}

/* Popup detail profil pelamar (klik kartu). Ditutup dengan tombol Tutup,
   klik area luar modal, atau tombol Escape. */
async function openApplicantDetail(id) {
  openModal({ title: 'Detail Profil Pelamar', body: loadingBlock(6), wide: true });
  let d;
  try {
    d = await api('GET', '/applicants/' + encodeURIComponent(id));
  } catch (err) {
    openModal({ title: 'Detail Profil Pelamar', body: errorBlock(err.message), wide: true });
    return;
  }
  const p = d.profile;
  const isSa = S.user.role === 'superadmin';
  openModal({
    title: 'Detail Profil Pelamar',
    body: applicantDetailHtml(p, p.photo_url),
    wide: true,
    footer: (isSa ? '' :
        '<span class="apt-ro-note" style="margin-right:auto;align-self:center;display:inline-flex;align-items:center;gap:6px;color:var(--muted);font-size:12.5px">' +
        icon('lock', 13) + ' Mode lihat saja (read-only)</span>') +
      '<button type="button" class="btn btn-outline" id="apt-close">' + icon('close') + ' Tutup</button>' +
      (isSa
        ? '<button type="button" class="btn btn-ghost-danger" id="apt-del">' + icon('trash') + ' Hapus</button>' +
          '<button type="button" class="btn btn-primary" id="apt-edit">' + icon('edit') + ' Edit Profil</button>'
        : '')
  });
  qs('#apt-close').addEventListener('click', closeModal);
  if (isSa) {
    qs('#apt-edit').addEventListener('click', () => openApplicantForm(p.id));
    qs('#apt-del').addEventListener('click', () => openApplicantDelete(p, () => vProfilPelamar()));
  }
}

/* Konfirmasi hapus profil pelamar (khusus Superadmin). */
function openApplicantDelete(p, after) {
  askConfirm('Hapus Profil Pelamar',
    'Profil pelamar "' + applicantFullName(p) + '" beserta fotonya akan dihapus secara permanen. Lanjutkan?',
    'Ya, Hapus', true).then(async ok => {
      if (!ok) return;
      try {
        await api('DELETE', '/applicants/' + encodeURIComponent(p.id));
        toast('Profil pelamar berhasil dihapus.', 'success');
        if (after) after();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
}

/* Selektor dengan nilai tersimpan; bila nilai lama tidak ada di daftar
   opsi, nilai itu ditambahkan di akhir agar tidak hilang saat mengedit. */
function applicantSelect(id2, label, opts, cur) {
  const list = opts.slice();
  if (cur && list.indexOf(cur) === -1) list.push(cur);
  return '<div class="field"><label>' + label + '</label><select id="' + id2 + '">' +
    '<option value="">- Pilih -</option>' +
    list.map(o => '<option value="' + esc(o) + '"' + (cur === o ? ' selected' : '') + '>' + esc(o) + '</option>').join('') +
    '</select></div>';
}

/* Form tambah/ubah profil pelamar (khusus Superadmin), dengan unggah foto
   pasfoto (rasio 4x6 cm / 2:3) dan tombol Pratinjau sebelum disimpan. */
async function openApplicantForm(id, draft) {
  const isEdit = !!id;
  let p = (draft && typeof draft === 'object') ? draft : null;
  if (!p) {
    if (isEdit) {
      openModal({ title: 'Edit Profil Pelamar', body: loadingBlock(6), wide: true });
      try {
        const d = await api('GET', '/applicants/' + encodeURIComponent(id));
        p = d.profile;
      } catch (err) {
        openModal({ title: 'Edit Profil Pelamar', body: errorBlock(err.message), wide: true });
        return;
      }
    } else {
      p = {};
    }
  }

  /* Berkas foto yang menunggu diunggah disimpan HANYA di memori runtime
     (bukan localStorage), pratinjau memakai object URL sementara. */
  const pending = draft && draft.__pendingFile ? draft.__pendingFile : null;
  const existingPhoto = (draft && draft.__photoUrl) || p.photo_url || null;
  const state = { file: pending || null, url: null };
  if (pending) state.url = URL.createObjectURL(pending);
  else if (draft && draft.__pendingUrl) state.url = draft.__pendingUrl;

  const basePhoto = () => state.url || existingPhoto || null;
  const photoBoxHtml = () => basePhoto()
    ? '<img src="' + esc(basePhoto()) + '" alt="Pratinjau foto pelamar">'
    : applicantPhotoHtml(null, p.full_name, 'apt-photo');

  const formHtml =
    '<div class="card" style="box-shadow:none;border:1px solid var(--line);margin:0 0 16px">' +
      '<div class="card-title">' + icon('camera') + ' Foto Pasfoto (rasio 4 x 6 cm)</div>' +
      '<div class="photo-pick">' +
        '<span class="apt-photo photo-pick-preview" id="pf-photo-box">' + photoBoxHtml() + '</span>' +
        '<div>' +
          '<input type="file" id="pf-photo-file" accept=".jpg,.jpeg,.png" style="display:none">' +
          '<button type="button" class="btn btn-outline btn-sm" id="pf-photo-btn">' + icon('camera') + ' ' +
            (basePhoto() ? 'Ganti Foto' : 'Unggah Foto') + '</button>' +
          '<div class="form-hint">JPG/JPEG/PNG, maksimal 2 MB. Disarankan pasfoto 4x6 cm (rasio 2:3). ' +
            'Foto tampil memenuhi bingkai tanpa distorsi (object-fit cover).</div>' +
          '<div id="pf-photo-err" class="form-alert hidden" style="margin-top:8px"></div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="apt-sec"><div class="apt-sec-title">A. Identitas &amp; Biodata</div><div class="form-grid">' +
      '<div class="field full"><label>Nama Lengkap <span class="req">*</span></label><input type="text" id="pf-name" maxlength="150" value="' + esc(p.full_name || '') + '"></div>' +
      '<div class="field"><label>Gelar Akademik/Profesi</label><input type="text" id="pf-title" maxlength="100" placeholder="Contoh: S.Kep, Dr." value="' + esc(p.academic_title || '') + '"></div>' +
      '<div class="field"><label>NIK</label><input type="text" id="pf-nik" maxlength="16" inputmode="numeric" placeholder="16 digit angka" value="' + esc(p.nik || '') + '"></div>' +
      '<div class="field"><label>Tempat Lahir</label><input type="text" id="pf-pob" maxlength="100" value="' + esc(p.place_of_birth || '') + '"></div>' +
      '<div class="field"><label>Tanggal Lahir</label><input type="date" id="pf-dob" value="' + (p.date_of_birth ? dateInput(p.date_of_birth) : '') + '"></div>' +
      applicantSelect('pf-gender', 'Jenis Kelamin', ['Laki-laki', 'Perempuan'],
        p.gender === 'L' ? 'Laki-laki' : p.gender === 'P' ? 'Perempuan' : '') +
      applicantSelect('pf-religion', 'Agama', RELIGION_OPTS, p.religion || '') +
      applicantSelect('pf-marital', 'Status Perkawinan', MARITAL_OPTS, p.marital_status || '') +
      '<div class="field full"><label>Alamat Lengkap</label><textarea id="pf-address" maxlength="500">' + esc(p.address || '') + '</textarea></div>' +
      '<div class="field"><label>Nomor HP/WhatsApp</label><input type="tel" id="pf-phone" maxlength="17" placeholder="08xxxxxxxxxx" value="' + esc(p.phone || '') + '"></div>' +
      '<div class="field"><label>Email</label><input type="email" id="pf-email" maxlength="150" value="' + esc(p.email || '') + '"></div>' +
    '</div></div>' +
    '<div class="apt-sec"><div class="apt-sec-title">B. Pendidikan</div><div class="form-grid">' +
      applicantSelect('pf-edu', 'Pendidikan Terakhir', EDU_OPTS, p.last_education || '') +
      '<div class="field"><label>Nama Institusi Pendidikan</label><input type="text" id="pf-inst" maxlength="150" value="' + esc(p.education_institution || '') + '"></div>' +
      '<div class="field"><label>Program Studi</label><input type="text" id="pf-prodi" maxlength="100" value="' + esc(p.study_program || '') + '"></div>' +
      '<div class="field"><label>Tahun Lulus</label><input type="number" id="pf-year" min="1960" max="2100" placeholder="Contoh: 2020" value="' + (p.graduation_year === null || p.graduation_year === undefined ? '' : esc(p.graduation_year)) + '"></div>' +
      '<div class="field"><label>IPK</label><input type="number" id="pf-gpa" min="0" max="4" step="0.01" placeholder="Contoh: 3.45" value="' + (p.gpa === null || p.gpa === undefined ? '' : esc(p.gpa)) + '"></div>' +
    '</div></div>' +
    '<div class="apt-sec"><div class="apt-sec-title">C. Informasi Profesi</div><div class="form-grid">' +
      '<div class="field"><label>Jenis Tenaga Medis/Tenaga Kesehatan</label><input type="text" id="pf-hwt" maxlength="80" placeholder="Contoh: Tenaga Kesehatan" value="' + esc(p.health_worker_type || '') + '"></div>' +
      '<div class="field"><label>Profesi</label><input type="text" id="pf-prof" maxlength="100" placeholder="Contoh: Perawat, Bidan, Sanitarian" value="' + esc(p.profession || '') + '"></div>' +
      '<div class="field"><label>Jabatan</label><input type="text" id="pf-pos" maxlength="100" value="' + esc(p.position || '') + '"></div>' +
      '<div class="field"><label>Nomor STR</label><input type="text" id="pf-str" maxlength="60" value="' + esc(p.str_number || '') + '"></div>' +
      '<div class="field"><label>Masa Berlaku STR (jika tersedia)</label><input type="date" id="pf-str-exp" value="' + (p.str_expiry ? dateInput(p.str_expiry) : '') + '"></div>' +
      '<div class="field full"><label>Pengalaman Kerja</label><textarea id="pf-exp" maxlength="2000" placeholder="Riwayat pekerjaan, lama bekerja, tempat kerja...">' + esc(p.work_experience || '') + '</textarea></div>' +
      '<div class="field full"><label>Riwayat Pelatihan dan Sertifikasi</label><textarea id="pf-training" maxlength="2000" placeholder="Pelatihan/sertifikasi yang pernah diikuti...">' + esc(p.training_history || '') + '</textarea></div>' +
      '<div class="field full"><label>Kompetensi / Keahlian</label><textarea id="pf-comp" maxlength="2000" placeholder="Keahlian utama...">' + esc(p.competencies || '') + '</textarea></div>' +
    '</div></div>' +
    '<div class="apt-sec"><div class="apt-sec-title">D. Informasi Pendaftaran</div><div class="form-grid">' +
      '<div class="field"><label>Kode Formasi yang Dilamar</label><input type="text" id="pf-fcode" maxlength="40" placeholder="Contoh: F-01" value="' + esc(p.formation_code || '') + '"></div>' +
      '<div class="field"><label>Nama Formasi yang Dilamar</label><input type="text" id="pf-fname" maxlength="150" value="' + esc(p.formation_name || '') + '"></div>' +
      '<div class="field"><label>Unit Penempatan yang Dipilih</label><input type="text" id="pf-unit" maxlength="150" value="' + esc(p.placement_unit || '') + '"></div>' +
      '<div class="field"><label>Nomor Registrasi (jika tersedia)</label><input type="text" id="pf-regno" maxlength="60" value="' + esc(p.registration_number || '') + '"></div>' +
      '<div class="field full"><label>Informasi Tambahan</label><textarea id="pf-addinfo" maxlength="2000">' + esc(p.additional_info || '') + '</textarea></div>' +
    '</div></div>';

  openModal({
    title: isEdit ? 'Edit Profil Pelamar' : 'Tambah Profil Pelamar',
    body: formHtml,
    wide: true,
    footer:
      '<button type="button" class="btn btn-outline" id="pf-cancel">Batal</button>' +
      '<button type="button" class="btn btn-outline" id="pf-preview">' + icon('eye') + ' Pratinjau</button>' +
      '<button type="button" class="btn btn-primary" id="pf-save">' + icon('check') + ' ' + (isEdit ? 'Simpan Perubahan' : 'Simpan Profil') + '</button>'
  });

  const selVal = id2 => { const el = document.getElementById(id2); return el ? el.value : ''; };
  const genderVal = () => selVal('pf-gender') === 'Laki-laki' ? 'L' : selVal('pf-gender') === 'Perempuan' ? 'P' : '';

  const collect = () => ({
    full_name: val('pf-name'),
    academic_title: val('pf-title'),
    nik: val('pf-nik'),
    place_of_birth: val('pf-pob'),
    date_of_birth: val('pf-dob'),
    gender: genderVal(),
    religion: selVal('pf-religion'),
    marital_status: selVal('pf-marital'),
    address: val('pf-address'),
    phone: val('pf-phone'),
    email: val('pf-email'),
    last_education: selVal('pf-edu'),
    education_institution: val('pf-inst'),
    study_program: val('pf-prodi'),
    graduation_year: val('pf-year'),
    gpa: val('pf-gpa'),
    health_worker_type: val('pf-hwt'),
    profession: val('pf-prof'),
    position: val('pf-pos'),
    str_number: val('pf-str'),
    str_expiry: val('pf-str-exp'),
    work_experience: val('pf-exp'),
    training_history: val('pf-training'),
    competencies: val('pf-comp'),
    formation_code: val('pf-fcode'),
    formation_name: val('pf-fname'),
    placement_unit: val('pf-unit'),
    registration_number: val('pf-regno'),
    additional_info: val('pf-addinfo')
  });

  const draftForRestore = body => Object.assign({}, body, {
    __pendingFile: state.file,
    __pendingUrl: state.url,
    __photoUrl: existingPhoto
  });

  async function saveApplicant(body) {
    if (!body.full_name) {
      toast('Nama lengkap pelamar wajib diisi.', 'warn');
      const el = document.getElementById('pf-name');
      if (el) el.focus();
      return;
    }
    const btn = qs('#pf-save2') || qs('#pf-save');
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      let savedId = id;
      if (isEdit) {
        await api('PUT', '/applicants/' + encodeURIComponent(id), body);
      } else {
        const r = await api('POST', '/applicants', body);
        savedId = r.profile.id;
      }
      if (state.file) {
        const fd = new FormData();
        fd.append('photo', state.file);
        await api('POST', '/applicants/' + encodeURIComponent(savedId) + '/photo', fd);
      }
      toast(isEdit ? 'Profil pelamar berhasil diperbarui.' : 'Profil pelamar berhasil ditambahkan.', 'success');
      closeModal();
      vProfilPelamar();
    } catch (err) {
      toast(err.message, 'error');
      if (btn) { btn.disabled = false; btn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Profil'; }
    }
  }

  qs('#pf-cancel').addEventListener('click', closeModal);

  qs('#pf-photo-btn').addEventListener('click', () => qs('#pf-photo-file').click());
  qs('#pf-photo-file').addEventListener('change', e => {
    const f = e.target.files[0];
    const errBox = qs('#pf-photo-err');
    errBox.classList.add('hidden');
    if (!f) return;
    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(f.type)) {
      errBox.textContent = 'Format foto harus JPG, JPEG, atau PNG.';
      errBox.classList.remove('hidden'); e.target.value = ''; return;
    }
    if (f.size > 2 * 1024 * 1024) {
      errBox.textContent = 'Ukuran foto maksimal 2 MB.';
      errBox.classList.remove('hidden'); e.target.value = ''; return;
    }
    state.file = f;
    if (state.url) { try { URL.revokeObjectURL(state.url); } catch (_) { /* abaikan */ } }
    state.url = URL.createObjectURL(f);
    qs('#pf-photo-box').innerHTML = '<img src="' + esc(state.url) + '" alt="Pratinjau foto pelamar">';
    e.target.value = '';
  });

  /* Pratinjau profil sebelum disimpan: nilai formulir DIAMBIL TERLEBIH
     DAHULU (sebelum modal diganti), lalu popup pratinjau ditampilkan dengan
     tata letak yang sama persis dengan popup detail profil. */
  qs('#pf-preview').addEventListener('click', () => {
    const body = collect();
    if (!body.full_name) {
      toast('Nama lengkap wajib diisi untuk pratinjau.', 'warn');
      const el = document.getElementById('pf-name');
      if (el) el.focus();
      return;
    }
    const previewProfile = Object.assign({}, body, {
      date_of_birth: body.date_of_birth || null,
      str_expiry: body.str_expiry || null,
      graduation_year: body.graduation_year ? parseInt(body.graduation_year, 10) : null,
      gpa: body.gpa ? body.gpa : null,
      photo_path: null,
      photo_url: null
    });
    const previewUrl = basePhoto();
    openModal({
      title: 'Pratinjau Profil Pelamar (belum tersimpan)',
      body: applicantDetailHtml(previewProfile, previewUrl),
      wide: true,
      footer:
        '<button type="button" class="btn btn-outline" id="pf-back">' + icon('back') + ' Kembali Mengedit</button>' +
        '<button type="button" class="btn btn-primary" id="pf-save2">' + icon('check') + ' ' + (isEdit ? 'Simpan Perubahan' : 'Simpan Profil') + '</button>'
    });
    qs('#pf-back').addEventListener('click', () => openApplicantForm(id, draftForRestore(body)));
    qs('#pf-save2').addEventListener('click', () => saveApplicant(body));
  });

  qs('#pf-save').addEventListener('click', () => saveApplicant(collect()));
}

/* ==========================================================================
   IMPOR MASSAL PROFIL PELAMAR (CSV) & FOTO MASSAL (ZIP) - khusus Superadmin
   Alur CSV: pilih berkas -> pratinjau + validasi (lokal & database) + deteksi
   duplikat -> kebijakan duplikat (lewati/perbarui) -> konfirmasi -> impor
   bertahap -> laporan hasil (unduh CSV). Logika murni ada di import-utils.js.
   Alur ZIP: cocokkan berkas foto (JPG/PNG, nama berkas = nomor registrasi)
   dengan profil, konfirmasi (khusus yang sudah berfoto), unggah, laporan.
   ========================================================================== */
const IMP_MAX_FILE = 2 * 1024 * 1024;     // maksimal berkas CSV (2 MB)
const IMP_MAX_ZIP = 50 * 1024 * 1024;     // maksimal berkas ZIP (50 MB)
const IMP_MAX_PHOTO = 2 * 1024 * 1024;    // maksimal satu foto (2 MB)
const IMP_MAX_PHOTOS = 500;               // maksimal foto per ZIP

function impBadge(status) {
  const map = {
    valid: ['badge-green', 'Valid'],
    invalid: ['badge-red', 'Tidak Valid'],
    duplicate: ['badge-amber', 'Duplikat'],
    dupfile: ['badge-amber', 'Duplikat (berkas)'],
    inserted: ['badge-green', 'Ditambahkan'],
    updated: ['badge-blue', 'Diperbarui'],
    skipped: ['badge-gray', 'Dilewati'],
    failed: ['badge-red', 'Gagal'],
    paired: ['badge-green', 'Terpasang'],
    conflict: ['badge-red', 'Konflik'],
    unmatched: ['badge-amber', 'Tidak Cocok'],
    rejected: ['badge-red', 'Ditolak']
  };
  const m = map[status] || ['badge-gray', status || '-'];
  return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
}

function impChips(list) {
  return '<div class="imp-chips">' + list.map(x =>
    '<div class="imp-chip"><div class="imp-chip-val ' + (x.cls || '') + '">' + x.val + '</div>' +
    '<div class="imp-chip-lbl">' + esc(x.label) + '</div></div>').join('') + '</div>';
}

function impProgressHtml(id) {
  return '<div class="imp-progress-wrap"><div class="imp-progress" id="' + id + '-bar"><span style="width:0%"></span></div>' +
    '<div class="imp-progress-txt" id="' + id + '-txt">Menyiapkan...</div></div>';
}
function impSetProgress(id, done, total, text) {
  const bar = qs('#' + id + '-bar span');
  const txt = qs('#' + id + '-txt');
  const pct = total ? Math.round(done / total * 100) : 0;
  if (bar) bar.style.width = pct + '%';
  if (txt) txt.textContent = text || ('Memproses ' + done + '/' + total + '...');
}

function openApplicantImport() {
  const U = window.TS_IMPORT;
  if (!U) { toast('Pustaka impor belum termuat. Muat ulang halaman (Ctrl+Shift+R).', 'error'); return; }
  const st = { rows: [], policy: 'skip', fileName: '', lastSummary: null, finalRows: null, finalCounts: null };

  const step1 = () => {
    openModal({
      title: 'Upload Massal CSV - Profil Pelamar',
      wide: true,
      body:
        '<div class="card imp-card">' +
          '<div class="card-title">' + icon('info') + ' Petunjuk Pengisian</div>' +
          '<ol class="imp-guide">' +
            '<li>Unduh <b>template CSV resmi</b> lalu isi satu pelamar per baris. Kolom opsional boleh dikosongkan - jangan mengarang data yang tidak tersedia.</li>' +
            '<li>Baris header harus persis sama dengan template (30 kolom, urutan bebas). Berkas dengan header berbeda <b>ditolak</b>.</li>' +
            '<li>Format tanggal <b>YYYY-MM-DD</b> (disarankan; DD/MM/YYYY juga diterima). Tulis NIK dan nomor HP sebagai <b>teks</b> agar angka 0 di depan tidak hilang.</li>' +
            '<li>IPK dengan titik desimal (mis. 3.55) - koma juga diterima. Maksimal ' + U.LIMITS + ' baris per berkas CSV.</li>' +
            '<li>Data <b>diperiksa terlebih dahulu</b> (pratinjau, validasi, deteksi duplikat berdasarkan NIK, nomor registrasi, atau nama + tanggal lahir) dan <b>tidak ada yang tersimpan</b> sebelum Anda menekan tombol Impor.</li>' +
          '</ol>' +
          '<div class="form-hint">Gelar depan (mis. dr.) dan gelar belakang (mis. S.Kep) digabung menjadi gelar pada profil. ' +
          'Foto dilengkapi setelah impor melalui edit tiap profil, atau massal melalui tombol <b>Foto Massal (ZIP)</b> (nama berkas foto = nomor registrasi).</div>' +
        '</div>' +
        '<div class="imp-actions">' +
          '<input type="file" id="imp-file" accept=".csv,text/csv" style="display:none">' +
          '<button type="button" class="btn btn-outline" id="imp-tpl">' + icon('download') + ' Download Template CSV</button>' +
          '<button type="button" class="btn btn-primary" id="imp-pick">' + icon('report') + ' Pilih File CSV...</button>' +
        '</div>' +
        '<div id="imp-err" class="form-alert hidden" style="margin-top:12px"></div>',
      footer: '<button type="button" class="btn btn-outline" id="imp-cancel">Batal</button>'
    });
    qs('#imp-cancel').addEventListener('click', closeModal);
    qs('#imp-tpl').addEventListener('click', () => {
      triggerDownload(new Blob([U.buildTemplateCsv()], { type: 'text/csv; charset=utf-8' }), 'template-impor-profil-pelamar.csv');
      toast('Template CSV diunduh.', 'success');
    });
    qs('#imp-pick').addEventListener('click', () => qs('#imp-file').click());
    qs('#imp-file').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) handleFile(f);
    });
  };

  const showErr = (msg) => {
    const box = qs('#imp-err');
    if (box) { box.textContent = msg; box.classList.remove('hidden'); }
  };

  const stepParseError = (msg, mapped) => {
    const detail = mapped ? '<div class="imp-headerr">' +
      (mapped.missing && mapped.missing.length ? '<div><b>Kolom kurang (' + mapped.missing.length + '):</b> ' + esc(mapped.missing.join(', ')) + '</div>' : '') +
      (mapped.extra && mapped.extra.length ? '<div><b>Kolom tidak dikenal (' + mapped.extra.length + '):</b> ' + esc(mapped.extra.join(', ')) + '</div>' : '') +
      '</div>' : '';
    openModal({
      title: 'Berkas CSV Ditolak',
      wide: true,
      body:
        '<div class="form-alert">' + esc(String(msg || '').split('\n')[0]) + '</div>' + detail +
        '<div class="form-hint">Perbaiki berkas mengikuti template resmi lalu unggah ulang. Header harus memuat persis 30 kolom template (nama kolom sama). ' +
        'Pastikan berkas berformat CSV teks (bukan .xlsx disimpan tanpa konversi).</div>',
      footer: '<button type="button" class="btn btn-outline" id="imp-back1">Kembali</button>'
    });
    qs('#imp-back1').addEventListener('click', step1);
  };

  const stepChecking = () => {
    openModal({
      title: 'Memeriksa Data dengan Database...',
      wide: true,
      body: impProgressHtml('imp-prog'),
      footer: ''
    });
  };

  const stepImporting = () => {
    openModal({
      title: 'Mengimpor Data...',
      wide: true,
      body: impProgressHtml('imp-imp'),
      footer: '<div class="form-hint">Jangan tutup halaman ini sampai proses selesai.</div>'
    });
  };

  /* Pemeriksaan server per batch (read-only). */
  const runServerCheck = async () => {
    const rows = st.rows;
    for (let i = 0; i < rows.length; i += U.CHECK_BATCH) {
      const batch = rows.slice(i, i + U.CHECK_BATCH);
      impSetProgress('imp-prog', Math.min(i + batch.length, rows.length), rows.length);
      const res = await api('POST', '/applicants/import-check?policy=' + st.policy,
        { rows: batch.map(r => ({ line: r.line, data: r.data })) });
      const byLine = {};
      (res.rows || []).forEach(rr => { byLine[rr.line] = rr; });
      rows.forEach(r => {
        const rr = byLine[r.line];
        if (!rr) return;
        r.serverStatus = rr.status;
        r.serverErrors = rr.errors || [];
        r.warnings = rr.warnings || [];
        r.duplicateOf = rr.duplicate_of || null;
        r.changes = rr.changes || null;
      });
    }
  };

  /* Gabungkan hasil lokal + server menjadi status akhir per baris. */
  const computeMerged = () => {
    let valid = 0, invalid = 0, dup = 0, warning = 0;
    st.rows.forEach(r => {
      const localErrs = r.localErrors || [];
      r.notes = [];
      if (r.warnings && r.warnings.length) {
        warning++;
        r.notes = r.notes.concat(r.warnings.map(w => 'Peringatan: ' + w));
      }
      if (localErrs.length) {
        r.status = 'invalid';
        r.notes = localErrs.concat(r.notes);
        invalid++;
        return;
      }
      if (r.inFileDupLine) {
        r.status = 'dupfile';
        r.notes.unshift('Duplikat di dalam berkas (sudah diproses pada baris ' + r.inFileDupLine + ').');
        dup++;
        return;
      }
      if (r.serverStatus === 'invalid') {
        r.status = 'invalid';
        r.notes = (r.serverErrors || []).concat(r.notes);
        invalid++;
        return;
      }
      if (r.serverStatus === 'duplicate') {
        r.status = 'duplicate';
        dup++;
        const d = r.duplicateOf;
        if (d) {
          r.notes.unshift('Sudah terdaftar: ' + (d.full_name || '-') +
            (d.registration_number ? ' (reg. ' + d.registration_number + ')' : '') + '.');
        }
        if (r.changes && Object.keys(r.changes).length) {
          const keys = Object.keys(r.changes);
          r.notes.push('Kebijakan "perbarui": ' + keys.length + ' kolom akan berubah (' + keys.join(', ') + ').');
        } else {
          r.notes.push('Data identik dengan profil yang sudah ada.');
        }
        return;
      }
      r.status = 'valid';
      valid++;
    });
    st.summary = { total: st.rows.length, valid, invalid, dup, warning };
    return st.summary;
  };

  const previewRowHtml = (r) => {
    const d = r.data;
    const form = (d.kode_formasi ? '<b>' + esc(d.kode_formasi) + '</b>' : '') +
      (d.nama_formasi ? (d.kode_formasi ? ' - ' : '') + esc(d.nama_formasi) : '') || '-';
    const notesHtml = (r.notes || []).length
      ? '<ul class="imp-notes">' + r.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>'
      : '<span class="imp-ok-note">' + icon('check', 12) + ' Siap diimpor</span>';
    return '<tr>' +
      '<td>' + r.line + '</td>' +
      '<td>' + impBadge(r.status) + '</td>' +
      '<td>' + esc(d.nama_lengkap || '-') + '</td>' +
      '<td>' + esc(d.nik || '-') + '</td>' +
      '<td>' + esc(d.nomor_registrasi || '-') + '</td>' +
      '<td>' + esc(d.profesi || d.jenis_tenaga || '-') + '</td>' +
      '<td>' + form + '</td>' +
      '<td>' + esc(d.unit_penempatan || '-') + '</td>' +
      '<td class="imp-notes-td">' + notesHtml + '</td>' +
      '</tr>';
  };

  const stepPreview = () => {
    const s = computeMerged();
    const importCount = s.valid + (st.policy === 'update' ? s.dup : 0);
    const problemRows = st.rows.filter(r => r.status !== 'valid');
    const validSample = st.rows.filter(r => r.status === 'valid').slice(0, 30);
    const shown = problemRows.concat(validSample);
    const table =
      '<div class="tbl-wrap imp-tbl-wrap"><table class="data imp-tbl"><thead><tr>' +
      '<th>Baris</th><th>Status</th><th>Nama</th><th>NIK</th><th>Reg.</th><th>Profesi</th><th>Formasi</th><th>Unit</th><th>Keterangan</th>' +
      '</tr></thead><tbody>' + shown.map(previewRowHtml).join('') + '</tbody></table></div>' +
      '<div class="table-info" style="margin-top:8px">Menampilkan ' + shown.length + ' baris: seluruh baris bermasalah/duplikat + ' +
      Math.min(s.valid, 30) + ' baris valid pertama (total data valid: ' + s.valid + ' baris). ' +
      'Laporan lengkap dapat diunduh setelah impor.</div>';

    openModal({
      title: 'Pratinjau Impor: ' + st.fileName,
      wide: true,
      body:
        impChips([
          { label: 'Total Data', val: s.total },
          { label: 'Valid (baru)', val: s.valid, cls: 'ok' },
          { label: 'Tidak Valid', val: s.invalid, cls: s.invalid ? 'bad' : '' },
          { label: 'Duplikat', val: s.dup, cls: s.dup ? 'warn' : '' },
          { label: 'Dengan Peringatan', val: s.warning, cls: s.warning ? 'warn' : '' }
        ]) +
        '<div class="imp-policy">' +
          '<div class="imp-policy-title">Kebijakan data duplikat (pencocokan berdasarkan NIK, nomor registrasi, atau nama + tanggal lahir):</div>' +
          '<label class="imp-radio"><input type="radio" name="imp-policy" value="skip"' + (st.policy === 'skip' ? ' checked' : '') + '> ' +
            '<span><b>Lewati data duplikat</b> (disarankan) - data yang sudah terdaftar tidak diubah.</span></label>' +
          '<label class="imp-radio"><input type="radio" name="imp-policy" value="update"' + (st.policy === 'update' ? ' checked' : '') + '> ' +
            '<span><b>Perbarui data yang sudah ada</b> - profil yang cocok ditimpa dengan data CSV (foto tidak berubah). ' +
            'Rincian perubahan tertulis di kolom keterangan.</span></label>' +
        '</div>' +
        table,
      footer:
        '<button type="button" class="btn btn-outline" id="imp-back2">Ganti Berkas</button>' +
        '<button type="button" class="btn btn-primary" id="imp-go"' + (importCount === 0 ? ' disabled' : '') + '>' +
          icon('check') + ' Impor ' + importCount + ' Data</button>'
    });
    document.querySelectorAll('input[name="imp-policy"]').forEach(radio => {
      radio.addEventListener('change', e => { st.policy = e.target.value; stepPreview(); });
    });
    qs('#imp-back2').addEventListener('click', step1);
    const go = qs('#imp-go');
    if (go && importCount > 0) go.addEventListener('click', runImport);
  };

  const runImport = () => {
    const s = st.summary;
    const msg = st.policy === 'update'
      ? 'Impor akan MENAMBAH ' + s.valid + ' profil baru dan MEMPERBARUI ' + s.dup +
        ' profil yang sudah terdaftar sesuai data CSV (foto dan pembuat data tidak berubah). Data di luar berkas tidak tersentuh. Lanjutkan?'
      : 'Impor akan MENAMBAH ' + s.valid + ' profil baru. Data duplikat dan tidak valid akan dilewati dan dilaporkan. Lanjutkan?';
    askConfirm('Konfirmasi Impor Data', msg, 'Ya, Impor Sekarang', st.policy === 'update').then(ok => {
      if (!ok) { stepPreview(); return; }
      stepImporting();
      doImport();
    });
  };

  const doImport = async () => {
    const send = st.rows.filter(r => r.status === 'valid' || (st.policy === 'update' && r.status === 'duplicate'));
    const results = {};
    try {
      for (let i = 0; i < send.length; i += U.IMPORT_BATCH) {
        const batch = send.slice(i, i + U.IMPORT_BATCH);
        impSetProgress('imp-imp', Math.min(i + batch.length, send.length), send.length);
        const res = await api('POST', '/applicants/import?policy=' + st.policy,
          { rows: batch.map(r => ({ line: r.line, data: r.data })) });
        (res.rows || []).forEach(rr => { results[rr.line] = rr; });
        st.lastSummary = res.summary || st.lastSummary;
      }
      buildFinalReport(results);
    } catch (err) {
      openModal({
        title: 'Impor Terhenti',
        wide: true,
        body:
          '<div class="form-alert">' + esc(err.message || 'Terjadi kesalahan saat impor.') + '</div>' +
          '<div class="form-hint">Batch sebelum kemalangan ini <b>kemungkinan sudah tersimpan</b> (tercatat pada audit log). ' +
          'Periksa daftar kartu Profil Pelamar, lalu koreksi berkas CSV dan impor kembali sisa datanya. ' +
          'Impor tidak pernah mengubah data di luar baris yang diproses.</div>',
        footer:
          '<button type="button" class="btn btn-outline" id="imp-err-close">Lihat Profil Pelamar</button>' +
          '<button type="button" class="btn btn-primary" id="imp-err-back">Kembali ke Pratinjau</button>'
      });
      qs('#imp-err-close').addEventListener('click', () => { closeModal(); vProfilPelamar(); });
      qs('#imp-err-back').addEventListener('click', stepPreview);
    }
  };

  const buildFinalReport = (results) => {
    st.finalRows = st.rows.map(r => {
      const base = {
        line: r.line,
        name: r.data.nama_lengkap,
        nik: r.data.nik,
        registration_number: r.data.nomor_registrasi
      };
      const sv = results[r.line];
      if (sv) {
        const label = sv.status === 'inserted' ? 'Ditambahkan' : sv.status === 'updated' ? 'Diperbarui'
          : sv.status === 'skipped' ? 'Dilewati' : 'Gagal';
        return Object.assign(base, { status: sv.status, statusLabel: label, notes: [sv.reason].filter(Boolean) });
      }
      if (r.status === 'invalid') return Object.assign(base, { status: 'failed', statusLabel: 'Gagal', notes: r.notes || [] });
      if (r.status === 'dupfile' || r.status === 'duplicate') return Object.assign(base, { status: 'skipped', statusLabel: 'Dilewati', notes: r.notes || [] });
      return Object.assign(base, { status: 'failed', statusLabel: 'Gagal', notes: ['Baris tidak terproses.'] });
    });
    const c = { total: st.finalRows.length, inserted: 0, updated: 0, skipped: 0, failed: 0 };
    st.finalRows.forEach(r => { c[r.status]++; });
    st.finalCounts = c;
    stepReport();
  };

  const stepReport = () => {
    const c = st.finalCounts;
    const failedRows = st.finalRows.filter(r => r.status === 'failed');
    const when = st.lastSummary && st.lastSummary.imported_at ? 'Waktu impor: ' + esc(st.lastSummary.imported_at) + ' (waktu database).' : '';
    const failedTable = failedRows.length
      ? '<div class="tbl-wrap imp-tbl-wrap" style="max-height:260px"><table class="data imp-tbl"><thead><tr>' +
        '<th>Baris</th><th>Nama</th><th>NIK</th><th>Reg.</th><th>Alasan Gagal</th></tr></thead><tbody>' +
        failedRows.map(r => '<tr><td>' + r.line + '</td><td>' + esc(r.name || '-') + '</td><td>' + esc(r.nik || '-') + '</td><td>' +
          esc(r.registration_number || '-') + '</td><td class="imp-notes-td"><ul class="imp-notes">' +
          (r.notes || []).map(n => '<li>' + esc(n) + '</li>').join('') + '</ul></td></tr>').join('') +
        '</tbody></table></div>'
      : '<div class="form-hint">' + icon('checkCircle', 14) + ' Tidak ada baris yang gagal.</div>';

    openModal({
      title: 'Laporan Hasil Impor',
      wide: true,
      body:
        impChips([
          { label: 'Data dalam CSV', val: c.total },
          { label: 'Ditambahkan', val: c.inserted, cls: 'ok' },
          { label: 'Diperbarui', val: c.updated, cls: 'ok' },
          { label: 'Dilewati (duplikat)', val: c.skipped, cls: c.skipped ? 'warn' : '' },
          { label: 'Gagal', val: c.failed, cls: c.failed ? 'bad' : '' }
        ]) +
        '<div class="imp-done-note">' + icon('checkCircle') + ' Impor selesai' + (when ? ' - ' + when : '') +
        '. Data baru langsung tampil pada daftar kartu Profil Pelamar dan tersimpan permanen di database. ' +
        'Seluruh aksi tercatat pada audit log.</div>' +
        failedTable,
      footer:
        '<button type="button" class="btn btn-outline" id="imp-rep-dl">' + icon('download') + ' Download Laporan CSV</button>' +
        (failedRows.length ? '<button type="button" class="btn btn-outline" id="imp-fail-dl">' + icon('download') + ' Download Data Gagal</button>' : '') +
        '<button type="button" class="btn btn-primary" id="imp-close">' + icon('check') + ' Kembali ke Profil Pelamar</button>'
    });
    qs('#imp-rep-dl').addEventListener('click', () => {
      triggerDownload(new Blob([U.buildImportReportCsv(st.finalRows)], { type: 'text/csv; charset=utf-8' }),
        'laporan-impor-profil-pelamar-' + U.stamp() + '.csv');
    });
    const fd = qs('#imp-fail-dl');
    if (fd) fd.addEventListener('click', () => {
      triggerDownload(new Blob([U.buildFailedCsv(failedRows)], { type: 'text/csv; charset=utf-8' }),
        'data-gagal-impor-' + U.stamp() + '.csv');
    });
    qs('#imp-close').addEventListener('click', () => { closeModal(); vProfilPelamar(); });
  };

  const handleFile = async (f) => {
    if (!/\.csv$/i.test(f.name)) { showErr('Berkas harus berekstensi .csv (simpan ulang dari Excel: Save As -> CSV UTF-8).'); return; }
    if (f.size > IMP_MAX_FILE) { showErr('Ukuran berkas maksimal 2 MB.'); return; }
    st.fileName = f.name;
    let text;
    try { text = await f.text(); }
    catch (_) { showErr('Berkas tidak dapat dibaca. Pastikan berkas CSV teks biasa.'); return; }

    const parsed = U.parseCsv(text);
    if (!parsed.ok) { stepParseError(parsed.error); return; }
    const mapped = U.mapRecords(parsed.records);
    if (!mapped.ok) {
      let msg;
      if (mapped.noData) msg = 'Berkas hanya berisi header / tidak ada baris data.';
      else msg = 'Header CSV tidak sesuai template resmi.';
      stepParseError(msg, mapped);
      return;
    }
    if (mapped.rows.length > U.LIMITS) {
      stepParseError('Jumlah baris data ' + mapped.rows.length + ' melebihi batas ' + U.LIMITS + ' per berkas. Pisahkan menjadi beberapa berkas.');
      return;
    }
    st.rows = U.markInFileDuplicates(mapped.rows);
    stepChecking();
    try {
      await runServerCheck();
    } catch (err) {
      stepParseError('Pemeriksaan ke database gagal: ' + (err.message || 'kesalahan jaringan'));
      return;
    }
    stepPreview();
  };

  step1();
}

/* ==========================================================================
   FOTO MASSAL (ZIP) - khusus Superadmin
   Berkas ZIP berisi JPG/PNG; NAMA BERKAS (tanpa ekstensi) harus sama dengan
   nomor registrasi pelamar. Foto yang tidak cocok TIDAK dipasangkan otomatis.
   Foto yang sudah ada hanya ditimpa setelah konfirmasi eksplisit.
   ========================================================================== */
async function openApplicantPhotoZip() {
  const U = window.TS_IMPORT;
  if (typeof JSZip === 'undefined') { toast('Pustaka ZIP belum termuat. Muat ulang halaman (Ctrl+Shift+R).', 'error'); return; }

  openModal({ title: 'Foto Massal (ZIP) - Profil Pelamar', body: loadingBlock(8), wide: true });
  const profiles = [];
  try {
    let page = 1, total = 0;
    do {
      const d = await api('GET', '/applicants?page=' + page + '&per_page=60');
      total = d.total || 0;
      (d.data || []).forEach(r => profiles.push(r));
      page++;
    } while (profiles.length < total && page <= 100);
  } catch (err) {
    openModal({ title: 'Foto Massal (ZIP)', body: errorBlock(err.message), wide: true });
    return;
  }

  const byReg = {};
  const dupRegs = {};
  profiles.forEach(p => {
    const reg = String(p.registration_number || '').trim();
    if (!reg) return;
    if (byReg.hasOwnProperty(reg)) { dupRegs[reg] = true; delete byReg[reg]; }
    else byReg[reg] = p;
  });
  const noRegCount = profiles.filter(p => !String(p.registration_number || '').trim()).length;
  const photoCount = profiles.filter(p => !!p.photo_path).length;

  const step1 = () => {
    openModal({
      title: 'Foto Massal (ZIP) - Profil Pelamar',
      wide: true,
      body:
        '<div class="card imp-card">' +
          '<div class="card-title">' + icon('info') + ' Cara Kerja</div>' +
          '<ol class="imp-guide">' +
            '<li>Susun foto (JPG/JPEG/PNG, maks 2 MB per foto) ke dalam satu berkas <b>ZIP</b>.</li>' +
            '<li>Nama berkas foto <b>tanpa ekstensi harus sama dengan nomor registrasi</b> pelamar, mis. berkas <b>REG-2026-001.jpg</b> dipasangkan ke pelamar dengan nomor registrasi REG-2026-001.</li>' +
            '<li>Sistem mencocokkan berdasarkan nomor registrasi; berkas yang tidak cocok <b>tidak</b> dipasangkan ke pelamar lain dan dilaporkan.</li>' +
            '<li>Foto yang sudah ada <b>hanya ditimpa setelah Anda mengonfirmasi</b>.</li>' +
            '<li>Maksimal ' + IMP_MAX_PHOTOS + ' foto per ZIP (ukuran ZIP maksimal 50 MB).</li>' +
          '</ol>' +
          '<div class="form-hint">Terdaftar: <b>' + profiles.length + '</b> profil (' + photoCount + ' sudah berfoto, ' + noRegCount +
          ' tanpa nomor registrasi - tidak dapat dicocokkan).</div>' +
        '</div>' +
        '<div class="imp-actions">' +
          '<input type="file" id="zip-file" accept=".zip,application/zip" style="display:none">' +
          '<button type="button" class="btn btn-primary" id="zip-pick">' + icon('camera') + ' Pilih File ZIP...</button>' +
        '</div>' +
        '<div id="zip-err" class="form-alert hidden" style="margin-top:12px"></div>',
      footer: '<button type="button" class="btn btn-outline" id="zip-cancel">Batal</button>'
    });
    qs('#zip-cancel').addEventListener('click', closeModal);
    qs('#zip-pick').addEventListener('click', () => qs('#zip-file').click());
    qs('#zip-file').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) handleZip(f);
    });
  };

  const showZipErr = (msg) => {
    const box = qs('#zip-err');
    if (box) { box.textContent = msg; box.classList.remove('hidden'); }
  };

  const handleZip = async (f) => {
    if (!/\.zip$/i.test(f.name)) { showZipErr('Berkas harus berekstensi .zip.'); return; }
    if (f.size > IMP_MAX_ZIP) { showZipErr('Ukuran ZIP maksimal 50 MB.'); return; }
    showZipErr('');
    let zip;
    try { zip = await JSZip.loadAsync(f); }
    catch (_) { showZipErr('ZIP tidak dapat dibaca (berkas rusak atau bukan ZIP).'); return; }

    const entries = [];
    zip.forEach((path, entry) => {
      if (entry.dir) return;
      const base = path.split('/').pop() || '';
      if (!base || base.charAt(0) === '.' || /__MACOSX/i.test(path)) return;
      const m = base.match(/\.(jpe?g|png)$/i);
      if (!m) return;
      entries.push({ path, base, ext: m[1].toLowerCase() });
    });
    if (!entries.length) { showZipErr('Tidak ada berkas JPG/JPEG/PNG di dalam ZIP.'); return; }
    if (entries.length > IMP_MAX_PHOTOS) { showZipErr('Jumlah foto ' + entries.length + ' melebihi batas ' + IMP_MAX_PHOTOS + ' per ZIP.'); return; }

    openModal({ title: 'Mencocokkan Foto...', body: impProgressHtml('zip-prog'), wide: true, footer: '' });
    const matched = [], others = [];
    let done = 0;
    for (const en of entries) {
      const stem = en.base.replace(/\.[^.]+$/, '').trim();
      impSetProgress('zip-prog', ++done, entries.length, 'Mencocokkan ' + done + '/' + entries.length + ' berkas...');
      if (dupRegs[stem]) {
        others.push({ file: en.base, reg: stem, status: 'conflict', profile: '-', note: 'Nomor registrasi ini dipakai lebih dari satu profil - tidak dipasangkan otomatis.' });
        continue;
      }
      const p = byReg[stem];
      if (!p) {
        others.push({ file: en.base, reg: stem, status: 'unmatched', profile: '-', note: 'Nomor registrasi tidak ditemukan pada profil manapun.' });
        continue;
      }
      let blob;
      try { blob = await zip.file(en.path).async('blob'); }
      catch (_) { others.push({ file: en.base, reg: stem, status: 'rejected', profile: '-', note: 'Isi berkas tidak dapat dibaca.' }); continue; }
      if (blob.size > IMP_MAX_PHOTO) {
        others.push({ file: en.base, reg: stem, status: 'rejected', profile: '-', note: 'Ukuran foto melebihi 2 MB.' });
        continue;
      }
      matched.push({
        file: en.base, reg: stem, status: 'paired',
        profile: p.full_name, profileId: p.id,
        hasExisting: !!p.photo_path,
        blob, mime: en.ext === 'png' ? 'image/png' : 'image/jpeg'
      });
    }
    stepMatchResult(matched, others);
  };

  const stepMatchResult = (matched, others) => {
    const overwrite = matched.filter(m => m.hasExisting).length;
    const rowsHtml = matched.map(m =>
      '<tr><td>' + esc(m.file) + '</td><td>' + esc(m.reg) + '</td><td>' + impBadge('paired') + '</td>' +
      '<td>' + esc(m.profile) + '</td><td>' + (m.hasExisting ? '<span class="imp-warn-note">akan mengganti foto lama</span>' : 'foto baru') + '</td></tr>'
    ).join('') + others.map(o =>
      '<tr><td>' + esc(o.file) + '</td><td>' + esc(o.reg) + '</td><td>' + impBadge(o.status) + '</td>' +
      '<td>' + esc(o.profile) + '</td><td>' + esc(o.note) + '</td></tr>'
    ).join('');
    const table = (matched.length + others.length)
      ? '<div class="tbl-wrap imp-tbl-wrap" style="max-height:300px"><table class="data imp-tbl"><thead><tr>' +
        '<th>Berkas</th><th>Registrasi</th><th>Status</th><th>Profil</th><th>Keterangan</th></tr></thead><tbody>' +
        rowsHtml + '</tbody></table></div>'
      : '';
    const unmatchedCount = others.filter(o => o.status !== 'rejected').length;
    openModal({
      title: 'Hasil Pencocokan Foto ZIP',
      wide: true,
      body:
        impChips([
          { label: 'Foto dalam ZIP', val: matched.length + others.length },
          { label: 'Cocok', val: matched.length, cls: matched.length ? 'ok' : '' },
          { label: 'Ganti Foto Lama', val: overwrite, cls: overwrite ? 'warn' : '' },
          { label: 'Tidak Cocok/Konflik', val: unmatchedCount, cls: unmatchedCount ? 'warn' : '' },
          { label: 'Ditolak', val: others.filter(o => o.status === 'rejected').length, cls: '' }
        ]) +
        '<div class="form-hint">Berkas yang "Tidak Cocok/Konflik" tidak akan dipasangkan ke pelamar manapun. ' +
        'Profil tanpa berkas foto di ZIP dapat dilengkapi melalui edit profil masing-masing.</div>' +
        table,
      footer:
        (matched.length ? '<button type="button" class="btn btn-primary" id="zip-go">' + icon('check') + ' Unggah ' + matched.length + ' Foto</button>' : '') +
        '<button type="button" class="btn btn-outline" id="zip-back">Pilih ZIP Lain</button>'
    });
    qs('#zip-back').addEventListener('click', step1);
    const go = qs('#zip-go');
    if (go && matched.length) go.addEventListener('click', () => {
      const msg = overwrite
        ? matched.length + ' foto akan diunggah. Perhatian: ' + overwrite + ' di antaranya akan MENGGANTI foto yang sudah ada pada profil terkait. Lanjutkan?'
        : matched.length + ' foto akan diunggah dan dipasangkan sesuai nomor registrasi. Lanjutkan?';
      askConfirm('Konfirmasi Unggah Foto Massal', msg, 'Ya, Unggah Sekarang', overwrite > 0).then(ok => {
        if (!ok) { stepMatchResult(matched, others); return; }
        uploadPhotos(matched, others);
      });
    });
  };

  const stepUploading = () => {
    openModal({
      title: 'Mengunggah Foto...',
      body: impProgressHtml('zip-up'),
      wide: true,
      footer: '<div class="form-hint">Jangan tutup halaman ini sampai proses selesai.</div>'
    });
  };

  const uploadPhotos = async (matched, others) => {
    stepUploading();
    const results = [];
    let ok = 0, bad = 0, done = 0;
    for (const m of matched) {
      try {
        const fd = new FormData();
        fd.append('photo', new File([m.blob], m.file, { type: m.mime }));
        await api('POST', '/applicants/' + encodeURIComponent(m.profileId) + '/photo', fd);
        results.push({ file: m.file, reg: m.reg, status: 'paired', profile: m.profile, note: m.hasExisting ? 'Foto lama diganti.' : 'Foto baru dipasangkan.' });
        ok++;
      } catch (err) {
        results.push({ file: m.file, reg: m.reg, status: 'failed', profile: m.profile, note: err.message || 'Gagal unggah.' });
        bad++;
      }
      done++;
      impSetProgress('zip-up', done, matched.length);
    }
    stepPhotoReport(results, ok, bad, others);
  };

  const stepPhotoReport = (results, ok, bad, others) => {
    const table = '<div class="tbl-wrap imp-tbl-wrap" style="max-height:300px"><table class="data imp-tbl"><thead><tr>' +
      '<th>Berkas</th><th>Registrasi</th><th>Status</th><th>Profil</th><th>Keterangan</th></tr></thead><tbody>' +
      results.concat(others || []).map(r => '<tr><td>' + esc(r.file) + '</td><td>' + esc(r.reg) + '</td><td>' + impBadge(r.status) + '</td>' +
        '<td>' + esc(r.profile) + '</td><td>' + esc(r.note) + '</td></tr>').join('') +
      '</tbody></table></div>';
    openModal({
      title: 'Laporan Foto Massal',
      wide: true,
      body:
        impChips([
          { label: 'Terpasang', val: ok, cls: 'ok' },
          { label: 'Gagal', val: bad, cls: bad ? 'bad' : '' },
          { label: 'Tidak Dipasangkan', val: (others || []).length, cls: (others || []).length ? 'warn' : '' }
        ]) +
        '<div class="imp-done-note">' + icon('checkCircle') + ' Selesai. Foto tersimpan permanen di database dan tampil pada kartu serta popup detail profil.</div>' +
        table,
      footer:
        '<button type="button" class="btn btn-outline" id="zip-rep-dl">' + icon('download') + ' Download Laporan Foto CSV</button>' +
        '<button type="button" class="btn btn-primary" id="zip-close">' + icon('check') + ' Kembali ke Profil Pelamar</button>'
    });
    qs('#zip-rep-dl').addEventListener('click', () => {
      triggerDownload(new Blob([U.buildPhotoReportCsv(results.concat(others || []))], { type: 'text/csv; charset=utf-8' }),
        'laporan-foto-massal-' + U.stamp() + '.csv');
    });
    qs('#zip-close').addEventListener('click', () => { closeModal(); vProfilPelamar(); });
  };

  step1();
}

/* ==========================================================================
   PENGATURAN SISTEM (Superadmin)
   Menyambungkan backend ts_settings_get / ts_settings_update (sudah tersedia)
   ke antarmuka. Nilai tersimpan permanen di tabel system_settings (Neon).
   ========================================================================== */

async function vPengaturan() {
  renderView('Pengaturan Sistem', loadingBlock(5));
  try {
    const d = await api('GET', '/settings');
    const s = d.settings || {};
    const ed = d.editable || {};
    const meta = [
      { key: 'default_passing_standard', label: 'Standar Kelulusan Default', hint: 'Skor 0-100. Dipakai bila skill tidak menentukan standar sendiri.' },
      { key: 'avatar_max_mb', label: 'Ukuran Maksimal Avatar/Foto (MB)', hint: 'Angka 1-10 MB per berkas foto.' },
      { key: 'login_max_attempts', label: 'Maksimal Percobaan Login Gagal', hint: 'Angka 3-20. Setelah batas ini username dikunci sementara.' },
      { key: 'lockout_minutes', label: 'Durasi Penguncian Login (menit)', hint: 'Angka 5-120 menit.' }
    ];
    const fields = meta.map(m =>
      '<div class="field"><label>' + esc(m.label) + ' <span class="req">*</span></label>' +
      '<input type="number" id="pg-' + m.key + '" min="' + (ed[m.key] ? ed[m.key].min : 0) + '" max="' + (ed[m.key] ? ed[m.key].max : 100) + '" step="1" value="' + esc(s[m.key] !== undefined ? (typeof s[m.key] === 'object' ? s[m.key].value ?? '' : s[m.key]) : '') + '">' +
      '<div class="form-hint">' + esc(m.hint) + '</div></div>'
    ).join('');
    renderView('Pengaturan Sistem',
      '<div class="page-head"><div><h2>Pengaturan Sistem</h2>' +
        '<div class="sub">Konfigurasi global aplikasi. Perubahan langsung tersimpan di database Neon dan tercatat pada Audit Log.</div></div></div>' +
      '<div class="card"><div class="card-title">' + icon('gear') + ' Konfigurasi Global</div>' +
        '<div class="form-grid">' + fields + '</div>' +
        '<div id="pg-error" class="form-alert hidden" style="margin-top:12px"></div>' +
        '<div style="margin-top:14px"><button type="button" class="btn btn-primary" id="pg-save">' + icon('check') + ' Simpan Pengaturan</button></div>' +
      '</div>');
    qs('#pg-save').addEventListener('click', async () => {
      const errBox = qs('#pg-error');
      errBox.classList.add('hidden');
      const body = {};
      meta.forEach(m => { body[m.key] = val('pg-' + m.key); });
      try {
        const r = await api('PUT', '/settings', body);
        toast('Pengaturan tersimpan.', 'success');
        vPengaturan();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });
  } catch (err) {
    renderView('Pengaturan Sistem', errorBlock(err.message));
  }
}

/* ==========================================================================
   BOOT
   ========================================================================== */
async function boot() {
  // Halaman pembuka tampil 3 detik, sambil mengecek sesi login
  const splash = qs('#splash');
  const started = Date.now();

  qs('#login-form').addEventListener('submit', doLogin);
  qs('#toggle-pwd').addEventListener('click', () => {
    const inp = qs('#login-password');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    qs('#toggle-pwd').setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
  });

  let session = null;
  try {
    session = await api('GET', '/auth/me');
    if (session && session.user) S.user = session.user;
  } catch (_) { /* belum login / backend belum dijangkau */ }

  const wait = Math.max(0, 3000 - (Date.now() - started));
  setTimeout(async () => {
    splash.style.opacity = '0';
    splash.style.transition = 'opacity .4s';
    setTimeout(() => splash.classList.add('hidden'), 420);
    if (S.user) {
      showApp();
    } else {
      showLogin();
    }
  }, wait);
}

document.addEventListener('DOMContentLoaded', boot);
/* ==========================================================================
   MODUL SKILL TEST PELAMAR (Seleksi Tenaga Medis & Tenaga Kesehatan)
   --------------------------------------------------------------------------
   Satu pelamar dinilai oleh maksimal 3 penguji secara INDEPENDEN.
   Nilai tersimpan permanen di database (Neon PostgreSQL) - tidak memakai
   localStorage. Kalkulasi rata-rata dilakukan di dalam database: pembagi =
   jumlah penguji yang telah FINALISASI. Zona waktu pelaksanaan WITA
   (Asia/Makassar). Laporan PDF individual per penguji dibuat dari data
   tersimpan (assets/js/pdf-skilltest.js).
   ========================================================================== */
const SKILLTEST_STATUS_META = {
  belum_dinilai:    { label: 'Belum Dinilai',             cls: 'badge-gray' },
  sedang_dinilai:   { label: 'Sedang Dinilai',            cls: 'badge-blue' },
  sebagian_selesai: { label: 'Sebagian Penguji Selesai',  cls: 'badge-amber' },
  seluruh_selesai:  { label: 'Seluruh Penguji Selesai',   cls: 'badge-green' }
};
const SKILLTEST_STATUS_LABEL = {
  belum_dinilai: 'Belum Dinilai', sedang_dinilai: 'Sedang Dinilai',
  sebagian_selesai: 'Sebagian Penguji Selesai', seluruh_selesai: 'Seluruh Penguji Selesai'
};
const ST_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ST_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
  'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function stBadge(status) {
  const m = SKILLTEST_STATUS_META[status] || { label: status || '-', cls: 'badge-gray' };
  return '<span class="badge ' + m.cls + '">' + esc(m.label) + '</span>';
}
function stFinalBadge(isFinal) {
  return isFinal
    ? '<span class="badge badge-green">FINAL</span>'
    : '<span class="badge badge-amber">Sementara</span>';
}
function stDayDateID(dateStr) {
  if (!dateStr) return '-';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(dateStr);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return ST_HARI[d.getDay()] + ', ' + d.getDate() + ' ' + ST_BULAN[d.getMonth()] + ' ' + d.getFullYear();
}
function stTime5(t) { return t ? String(t).slice(0, 5) : '-'; }
function stScheduleText(sc) {
  if (!sc || !sc.scheduled_date) return '<span style="color:var(--muted)">Belum diatur</span>';
  return esc(stDayDateID(sc.scheduled_date)) + ' | ' + esc(stTime5(sc.start_time)) + ' - ' +
    esc(stTime5(sc.end_time)) + ' WITA' + (sc.location ? ' | ' + esc(sc.location) : '') +
    (sc.room ? ' | Ruang: ' + esc(sc.room) : '');
}

/* Unduh PDF individual penguji (dari data tersimpan di database). */
async function skilltestPdfDownload(assignmentId, btn) {
  const old = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; btn.innerHTML = 'Menyiapkan...'; }
  try {
    if (!window.TS_SKILLTEST_PDF || !window.jspdf) {
      throw new Error('Pustaka PDF belum termuat. Muat ulang halaman lalu coba lagi.');
    }
    const data = await api('GET', '/skilltest/pdf-data?assignment_id=' + encodeURIComponent(assignmentId));
    if (!data.items || !data.items.length) {
      throw new Error('Belum ada nilai komponen tersimpan untuk dicetak.');
    }
    const filename = await window.TS_SKILLTEST_PDF.download(data);
    toast('PDF "' + filename + '" berhasil dibuat dan diunduh.', 'success');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
  }
}
/* Pratinjau PDF pada tab baru (untuk dilihat/cetak tanpa menyimpan berkas). */
async function skilltestPdfPreview(assignmentId, btn) {
  const old = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; btn.innerHTML = '...'; }
  try {
    if (!window.TS_SKILLTEST_PDF || !window.jspdf) {
      throw new Error('Pustaka PDF belum termuat. Muat ulang halaman lalu coba lagi.');
    }
    const data = await api('GET', '/skilltest/pdf-data?assignment_id=' + encodeURIComponent(assignmentId));
    if (!data.items || !data.items.length) {
      throw new Error('Belum ada nilai komponen tersimpan untuk dicetak.');
    }
    await window.TS_SKILLTEST_PDF.preview(data);
    toast('Pratinjau PDF dibuka pada tab baru.', 'info');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
  }
}

/* ==========================================================================
   PENGUJI - Daftar penugasan skill test pelamar
   ========================================================================== */
const STP = { q: '', page: 1 };
async function vSkilltestPenguji() {
  const F = STP;
  const load = async () => {
    renderView('Skill Test Pelamar', loadingBlock(6));
    try {
      const d = await api('GET', '/skilltest/my-assignments?q=' + encodeURIComponent(F.q) + '&page=' + F.page + '&per_page=10');
      const rows = d.data.map(r => {
        const sheetLabel = r.is_finalized ? '<span class="badge badge-green">Final</span>'
          : (r.item_count > 0 ? '<span class="badge badge-blue">Draf (' + r.item_count + ' komponen terisi)</span>'
            : '<span class="badge badge-gray">Belum Dinilai</span>');
        const peers = (r.peers || []).map(p =>
          esc(p.examiner_name) + ' = ' + (p.is_finalized ? '<b>' + fmtNum(p.total_score) + '</b> (final)' : 'belum final')
        ).join('<br>');
        return '<tr>' +
          '<td><b>' + esc(r.applicant_name) + '</b>' + (r.academic_title ? '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.academic_title) + '</span>' : '') +
          '<br><span style="font-size:11.5px;color:var(--muted)">Reg. ' + esc(r.registration_number || '-') + '</span>' +
          '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.formation_name || '-') + ' | ' + esc(r.placement_unit || '-') + '</span></td>' +
          '<td>' + esc(r.type_name) + '<br><span style="font-size:11.5px;color:var(--muted)">Penguji ' + esc(r.examiner_no || '-') + '/maks 3</span></td>' +
          '<td style="font-size:12px">' + stScheduleText(r.schedule) + '</td>' +
          '<td>' + sheetLabel + '<br><span style="font-size:12px;font-weight:700;color:var(--navy)">' + (r.total_score === null || r.total_score === undefined ? '-' : fmtNum(r.total_score)) + '</span>' +
          (r.correction_authorized ? '<br><span class="badge badge-amber">Koreksi diizinkan</span>' : '') + '</td>' +
          '<td style="font-size:11.5px">' + (peers || '-') +
          '<br><span style="color:var(--muted)">Rata-rata: <b>' + (r.average_score === null || r.average_score === undefined ? '-' : fmtNum(r.average_score)) + '</b> ' +
          (r.average_score === null || r.average_score === undefined ? '' : (r.average_is_final ? '(FINAL)' : '(Sementara)')) + '</span></td>' +
          '<td><div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-primary btn-sm" data-open="' + r.assignment_id + '">' + icon('edit') + ' Buka Lembar</button>' +
            (r.item_count > 0 ? '<button type="button" class="btn btn-outline btn-sm" data-pdf="' + r.assignment_id + '">' + icon('download') + ' PDF</button>' : '') +
          '</div></td>' +
        '</tr>';
      }).join('');
      renderView('Skill Test Pelamar',
        '<div class="page-head"><div><h2>Skill Test Pelamar</h2>' +
        '<div class="sub">Penugasan penilaian skill test pelamar yang menjadi tanggung jawab Anda. ' +
        'Nilai tersimpan permanen di database; penguji lain tidak dapat mengubah lembar Anda.</div></div>' +
        '<div class="page-actions"><span class="chip ok">Zona waktu pelaksanaan: WITA</span></div></div>' +
        '<div class="filter-bar">' +
          '<div class="field grow"><label>Cari Pelamar</label><input type="text" id="st-q" value="' + esc(F.q) + '" placeholder="Nama / no. registrasi / formasi / jenis test"></div>' +
        '</div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr>' +
              '<th>Pelamar</th><th>Jenis Test</th><th>Pelaksanaan (WITA)</th><th>Lembar Anda</th><th>Penguji Lain</th><th>Aksi</th>' +
              '</tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada penugasan', 'Superadmin akan menugaskan pelamar skill test kepada Anda melalui modul Skill Test Pelamar.')) +
          '<div class="table-foot"><div></div><div id="st-pager"></div></div>' +
        '</div>');
      renderPager('st-pager', d.page, d.per_page, d.total, p => { F.page = p; load(); });
      document.querySelectorAll('button[data-open]').forEach(b => b.addEventListener('click', () => { location.hash = '#/skilltest-lembar/' + b.dataset.open; }));
      document.querySelectorAll('button[data-pdf]').forEach(b => b.addEventListener('click', () => skilltestPdfDownload(b.dataset.pdf, b)));
      const qIn = document.getElementById('st-q');
      if (qIn) qIn.addEventListener('input', debounce(() => { F.q = qIn.value.trim(); F.page = 1; load(); }, 400));
    } catch (err) {
      renderView('Skill Test Pelamar', errorBlock(err.message));
    }
  };
  load();
}

/* ==========================================================================
   PENGUJI - Lembar Penilaian Skill Test (input, simpan, finalisasi, PDF)
   ========================================================================== */
let STS = { data: null, dirty: false };

async function vSkilltestSheet(assignmentId) {
  STS = { data: null, dirty: false };
  renderView('Lembar Penilaian Skill Test', loadingBlock(8));
  try {
    const d = await api('GET', '/skilltest/sheet?assignment_id=' + encodeURIComponent(assignmentId));
    STS.data = d;
    const ap = d.applicant || {};
    const tt = d.test_type || {};
    const sh = d.sheet || null;
    const res = d.result || null;
    const locked = !!(sh && sh.is_finalized && !sh.correction_authorized);
    const correcting = !!(sh && sh.is_finalized && sh.correction_authorized);
    const editable = d.is_owner && !locked && d.components.length > 0 && Number(d.weight_total) === 100;

    const compRows = d.components.map((c, i) => {
      const det = (d.items || []).find(x => x.component_id === c.component_id);
      return '<div class="comp-row">' +
        '<div class="head"><span class="name">' + (i + 1) + '. ' + esc(c.name) + '</span>' +
        '<span class="meta">Bobot ' + fmtNum(c.weight) + '% | Maks ' + fmtNum(c.max_score) + '</span></div>' +
        (c.indicator ? '<div style="font-size:12.5px;color:var(--text-2);margin-bottom:6px"><b>Indikator:</b> ' + esc(c.indicator) + '</div>' : '') +
        '<div class="score-inline">' +
          '<label style="font-size:12.5px;color:var(--text-2)">Nilai:</label>' +
          '<input type="number" class="st-score" id="stc-' + i + '" data-ci="' + c.component_id + '" ' +
            'min="0" max="' + c.max_score + '" step="0.01" value="' + (det ? det.score : '') + '"' + (editable ? '' : ' disabled') + '>' +
          '<span class="max">/ ' + fmtNum(c.max_score) + '</span>' +
        '</div>' +
        '<div class="field" style="margin:8px 0 0"><label style="font-size:12.5px">Keterangan Komponen</label>' +
          '<input type="text" class="st-note" id="stn-' + i + '" data-ci="' + c.component_id + '" maxlength="500" value="' + esc(det ? det.notes || '' : '') + '"' + (editable ? '' : ' disabled') + '></div>' +
      '</div>';
    }).join('');

    const banner = !d.is_owner
      ? '<div class="banner info">' + icon('eye') + '<div><b>Mode lihat saja (Superadmin).</b> Lembar ini milik penguji; perubahan hanya dapat dilakukan penguji bersangkutan.</div></div>'
      : locked
        ? '<div class="banner danger">' + icon('lock') + '<div><b>Penilaian Anda sudah DIFINALISASI dan TERKUNCI.</b> Perubahan memerlukan otorisasi koreksi dari Superadmin beserta alasan resmi.</div></div>'
        : correcting
          ? '<div class="banner warn">' + icon('unlock') + '<div><b>Mode Koreksi Aktif.</b> Superadmin mengotorisasi koreksi dengan alasan: "' + esc(sh.correction_reason || '-') + '". Ubah nilai lalu finalisasi ulang. Seluruh perubahan tercatat pada Audit Log.</div></div>'
          : (Number(d.weight_total) !== 100
            ? '<div class="banner warn">' + icon('alert') + '<div><b>Total bobot komponen jenis test ini ' + fmtNum(d.weight_total) + '% (harus tepat 100%).</b> Minta Superadmin memperbaiki instrumen sebelum nilai dapat disimpan.</div></div>'
            : (sh
              ? '<div class="banner info">' + icon('info') + '<div>Lembar penilaian Anda terpisah dari penguji lain. Isi nilai tiap komponen, lalu Simpan Draf atau Finalisasi. Penyimpanan aman meskipun penguji lain menginput secara bersamaan.</div></div>'
              : '<div class="banner info">' + icon('play') + '<div>Lembar penilaian siap diisi.</div></div>'));

    const savedInfo = sh
      ? (sh.is_finalized
        ? '<span class="badge badge-green">FINAL - terkunci</span> Difinalisasi: ' + (sh.finalized_at ? fmtDT(sh.finalized_at) + ' WITA' : '-')
        : (sh.last_saved_at
          ? '<span class="badge badge-blue">Draf tersimpan</span> Terakhir disimpan: ' + fmtDT(sh.last_saved_at) + ' WITA'
          : '<span class="badge badge-gray">Belum pernah disimpan</span>'))
      : '<span class="badge badge-gray">Belum pernah disimpan</span>';

    const resultInfo = res
      ? '<div class="card"><div class="card-title">' + icon('chart') + ' Rekap Nilai Pelamar Ini (otomatis dari database)</div>' +
        '<dl class="dl">' +
        '<dt>Rata-rata penguji finalisasi</dt><dd><b style="font-size:18px;color:var(--navy)">' +
          (res.average_score === null || res.average_score === undefined ? '-' : fmtNum(res.average_score)) + '</b> ' + stFinalBadge(res.average_is_final) + '</dd>' +
        '<dt>Penguji finalisasi / ditugaskan</dt><dd>' + res.finalized_count + ' / ' + res.assigned_count + '</dd>' +
        '<dt>Status penilaian</dt><dd>' + stBadge(res.status) + '</dd>' +
        (res.average_is_final && res.final_outcome
          ? '<dt>Hasil akhir</dt><dd>' + badge(res.final_outcome === 'kompeten' ? 'kompeten' : 'belum_kompeten') + ' (standar ' + fmtNum(res.passing_standard) + ')</dd>'
          : '<dt>Standar kelulusan</dt><dd>' + fmtNum(res.passing_standard) + '</dd>') +
        '</dl></div>'
      : '';

    const totalNow = (d.items || []).reduce((s, x) => s + (Number(x.score) / Number(x.max_score)) * Number(x.weight), 0);

    renderView('Lembar Penilaian Skill Test',
      '<div class="page-head"><div style="display:flex;align-items:center;gap:10px">' +
        '<a class="btn btn-outline btn-sm" href="#/skilltest">' + icon('back') + ' Kembali</a>' +
        '<div><h2>Lembar Penilaian Skill Test</h2><div class="sub">' + esc(tt.name) + ' - ' + esc(ap.full_name || '') + ' (Reg. ' + esc(ap.registration_number || '-') + ')</div></div></div>' +
        '<div class="page-actions">' +
          '<span class="chip ' + (Number(d.weight_total) === 100 ? 'ok' : 'bad') + '">Total bobot: ' + fmtNum(d.weight_total) + '%</span>' +
          ((d.items || []).length ? '<button type="button" class="btn btn-outline btn-sm" id="st-pdf-prev">' + icon('printer') + ' Pratinjau PDF</button>' +
          '<button type="button" class="btn btn-teal btn-sm" id="st-pdf-dl">' + icon('download') + ' Unduh PDF</button>' : '') +
        '</div></div>' +

      '<div class="card"><div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">' +
        avatarHtml(ap.photo_url, ap.full_name, 'lg') +
        '<div style="flex:1;min-width:260px"><dl class="dl">' +
          '<dt>Nama Pelamar</dt><dd>' + esc(ap.full_name || '-') + (ap.academic_title ? ', ' + esc(ap.academic_title) : '') + '</dd>' +
          '<dt>No. Registrasi</dt><dd>' + esc(ap.registration_number || '-') + '</dd>' +
          '<dt>Formasi/Jabatan</dt><dd>' + esc(ap.formation_name || '-') + ' (' + esc(ap.formation_code || '-') + ')</dd>' +
          '<dt>Unit Penempatan</dt><dd>' + esc(ap.placement_unit || '-') + '</dd>' +
          '<dt>Profesi</dt><dd>' + esc(ap.profession || '-') + '</dd>' +
        '</dl></div>' +
        '<div><dl class="dl">' +
          '<dt>Pelaksanaan (WITA)</dt><dd>' + stScheduleText(d.schedule) + '</dd>' +
          '<dt>Jenis/Kategori Test</dt><dd>' + esc(tt.name || '-') + '</dd>' +
          '<dt>Standar Kelulusan</dt><dd>' + fmtNum(tt.passing_standard) + '</dd>' +
          '<dt>Penguji</dt><dd><b>' + esc(S.user.full_name) + '</b> (Penguji ' + esc((d.peers || []).findIndex(p => p.examiner_name === S.user.full_name) + 1 || '-') + ' dari maks 3)</dd>' +
          '<dt>Status lembar</dt><dd>' + savedInfo + '</dd>' +
        '</dl></div>' +
        '<div>' + (editable
          ? '<div style="text-align:center"><div style="font-size:12px;color:var(--muted)">Total Sementara Anda</div>' +
            '<div style="font-size:28px;font-weight:800;color:var(--navy)" id="st-live-total">' + fmtNum(totalNow) + '</div></div>'
          : '<span class="badge badge-gray">Lembar tidak dapat diubah</span>') + '</div>' +
      '</div></div>' +

      banner +

      (d.components.length === 0
        ? '<div class="card">' + emptyBlock('Instrumen belum memiliki komponen penilaian', 'Minta Superadmin menambahkan komponen pada modul Skill Test Pelamar > Instrumen.') + '</div>'
        : '<div class="card"><div class="card-title">' + icon('clipboard') + ' Komponen Penilaian (Instrumen ' + esc(tt.name) + ')</div>' + compRows + '</div>' +

          '<div class="card"><div class="card-title">' + icon('edit') + ' Kesimpulan Penilaian / Catatan Penguji</div>' +
            '<div class="field"><textarea id="st-notes" maxlength="2000" placeholder="Kesimpulan hasil penilaian, kekuatan/kelemahan pelamar, catatan penting lain." ' +
              (editable ? '' : ' disabled') + '>' + esc(sh ? sh.notes || '' : '') + '</textarea></div>' +
            '<div id="st-error" class="form-alert hidden" style="margin-top:10px"></div>' +
            (editable
              ? '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;align-items:center">' +
                '<button type="button" class="btn btn-outline" id="st-save">' + icon('download') + ' Simpan Draf</button>' +
                '<button type="button" class="btn btn-teal" id="st-finalize">' + icon('checkCircle') + (correcting ? ' Finalisasi Ulang (Koreksi)' : ' Finalisasi Penilaian') + '</button>' +
                '<span id="st-saving" class="chip" style="display:none">Menyimpan...</span>' +
                '<span id="st-saved-at" style="font-size:12px;color:var(--muted)">' + (sh && sh.last_saved_at ? 'Terakhir disimpan ' + fmtDT(sh.last_saved_at) + ' WITA' : 'Belum tersimpan') + '</span>' +
                '</div>'
              : '') +
          '</div>' +
          resultInfo));

    document.querySelectorAll('button[data-open]').forEach(() => {});
    const prevBtn = document.getElementById('st-pdf-prev');
    if (prevBtn) prevBtn.addEventListener('click', () => skilltestPdfPreview(assignmentId, prevBtn));
    const dlBtn = document.getElementById('st-pdf-dl');
    if (dlBtn) dlBtn.addEventListener('click', () => skilltestPdfDownload(assignmentId, dlBtn));
    if (!editable) return;

    const readForm = () => {
      const items = [];
      document.querySelectorAll('.st-score').forEach(inp => {
        if (inp.value === '') return;
        items.push({
          component_id: inp.dataset.ci,
          score: Number(inp.value),
          notes: (document.querySelector('.st-note[data-ci="' + inp.dataset.ci + '"]') || {}).value || null
        });
      });
      return { items, notes: val('st-notes') || null };
    };

    const updateLive = () => {
      let total = 0;
      STS.data.components.forEach((c, i) => {
        const inp = document.getElementById('stc-' + i);
        if (!inp || inp.value === '') return;
        total += (Number(inp.value) / Number(c.max_score)) * Number(c.weight);
      });
      const lt = document.getElementById('st-live-total');
      if (lt) lt.textContent = fmtNum(total);
      STS.dirty = true;
    };
    document.querySelectorAll('.st-score').forEach(inp => inp.addEventListener('input', updateLive));
    document.querySelectorAll('.st-note').forEach(inp => inp.addEventListener('input', () => { STS.dirty = true; }));
    const notesEl = document.getElementById('st-notes');
    if (notesEl) notesEl.addEventListener('input', () => { STS.dirty = true; });

    const errBox = document.getElementById('st-error');
    const savingChip = document.getElementById('st-saving');
    const savedAt = document.getElementById('st-saved-at');

    const doSave = async (finalize) => {
      errBox.classList.add('hidden');
      const body = readForm();
      const compCount = STS.data.components.length;
      if (body.items.length < compCount) {
        errBox.textContent = 'Semua komponen wajib bernilai (' + body.items.length + ' dari ' + compCount + ' komponen terisi).';
        errBox.classList.remove('hidden');
        return;
      }
      const total = body.items.reduce((s, x, idx) => {
        const c = STS.data.components.find(cc => cc.component_id === x.component_id);
        return s + (Number(x.score) / Number(c.max_score)) * Number(c.weight);
      }, 0);
      if (finalize) {
        const okgo = await askConfirm('Finalisasi Penilaian Skill Test',
          'Total nilai Anda: ' + fmtNum(total) + '. Setelah difinalisasi, lembar Anda TERKUNCI dan ikut dihitung dalam nilai rata-rata pelamar ' +
          '(saat ini ' + (STS.data.result ? STS.data.result.finalized_count : 0) + ' dari ' + (STS.data.result ? STS.data.result.assigned_count : 0) + ' penguji finalisasi). ' +
          'Perubahan selanjutnya memerlukan otorisasi koreksi Superadmin. Lanjutkan?',
          'Ya, Finalisasi');
        if (!okgo) return;
      }
      savingChip.style.display = '';
      document.getElementById('st-save').disabled = true;
      document.getElementById('st-finalize').disabled = true;
      try {
        const r = await api('PUT', '/skilltest/sheet/' + assignmentId, Object.assign({}, body, { finalize }));
        STS.dirty = false;
        toast(finalize
          ? 'Penilaian DIFINALISASI. Total nilai Anda ' + fmtNum(r.total_score) + '. Rata-rata pelamar ' + (r.average_score === null ? '-' : fmtNum(r.average_score)) + (r.average_is_final ? ' (FINAL).' : ' (sementara, ' + r.finalized_count + '/' + r.assigned_count + ' penguji finalisasi).')
          : 'Draf penilaian tersimpan permanen di database. Total sementara ' + fmtNum(r.total_score) + '.', 'success');
        if (savedAt) savedAt.textContent = 'Terakhir disimpan ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WITA';
        vSkilltestSheet(assignmentId);
      } catch (err) {
        errBox.textContent = err.message + ' Data yang belum berhasil disimpan TIDAK dianggap tersimpan - silakan coba lagi.';
        errBox.classList.remove('hidden');
      } finally {
        savingChip.style.display = 'none';
        document.getElementById('st-save').disabled = false;
        document.getElementById('st-finalize').disabled = false;
      }
    };
    document.getElementById('st-save').addEventListener('click', () => doSave(false));
    document.getElementById('st-finalize').addEventListener('click', () => doSave(true));

    window.addEventListener('beforeunload', stBeforeUnload);
  } catch (err) {
    renderView('Lembar Penilaian Skill Test', errorBlock(err.message));
  }
}
function stBeforeUnload(e) {
  if (STS && STS.dirty) { e.preventDefault(); e.returnValue = ''; }
}
window.removeEventListener('hashchange', stCleanupRoute);
function stCleanupRoute() { window.removeEventListener('beforeunload', stBeforeUnload); }
window.addEventListener('hashchange', stCleanupRoute);

/* ==========================================================================
   SUPERADMIN - Modul Skill Test Pelamar (rekap, penugasan, pelaksanaan,
   instrumen, koreksi, final manual, PDF seluruh penguji)
   ========================================================================== */
const SKSA = { tab: 'rekap', q: '', type: '', status: '', page: 1 };

async function vSkilltestSA() {
  renderView('Skill Test Pelamar (Seleksi)', loadingBlock(6));
  try {
    const types = (await api('GET', '/skilltest/types')).data || [];
    renderView('Skill Test Pelamar (Seleksi)',
      '<div class="page-head"><div><h2>Skill Test Pelamar (Seleksi)</h2>' +
      '<div class="sub">Rekapitulasi penilaian pelamar oleh maksimal 3 penguji per jenis test, pengelolaan penugasan, pelaksanaan (WITA), instrumen, dan laporan PDF individual.</div></div>' +
      '<div class="page-actions"><button type="button" class="btn btn-primary" id="sksa-assign">' + icon('plus') + ' Tugaskan Penguji</button>' +
      '<button type="button" class="btn btn-outline" id="sksa-schedule">' + icon('calendar') + ' Atur Pelaksanaan</button></div></div>' +
      '<div class="tabs">' +
        '<button type="button" id="tab-rekap" class="' + (SKSA.tab === 'rekap' ? 'active' : '') + '">Rekapitulasi Hasil</button>' +
        '<button type="button" id="tab-instrumen" class="' + (SKSA.tab === 'instrumen' ? 'active' : '') + '">Instrumen Penilaian</button>' +
      '</div>' +
      '<div id="sksa-body">' + loadingBlock(5) + '</div>');
    qs('#tab-rekap').addEventListener('click', () => { SKSA.tab = 'rekap'; vSkilltestSA(); });
    qs('#tab-instrumen').addEventListener('click', () => { SKSA.tab = 'instrumen'; vSkilltestSA(); });
    qs('#sksa-assign').addEventListener('click', () => openSkilltestAssignModal(types));
    qs('#sksa-schedule').addEventListener('click', async () => {
      const t2 = (await api('GET', '/skilltest/types')).data || [];
      openSkilltestScheduleModal(t2, null, null);
    });
    if (SKSA.tab === 'rekap') await skilltestSARekap(types);
    else await skilltestSAInstrumen(types);
  } catch (err) {
    renderView('Skill Test Pelamar (Seleksi)', errorBlock(err.message));
  }
}

async function skilltestSARekap(types) {
  const body = qs('#sksa-body');
  const load = async () => {
    try {
      const d = await api('GET', '/skilltest/rekap?q=' + encodeURIComponent(SKSA.q) + '&test_type_id=' + encodeURIComponent(SKSA.type) + '&status=' + encodeURIComponent(SKSA.status) + '&page=' + SKSA.page + '&per_page=10');
      const rows = d.data.map(r => {
        const exCells = (r.examiners || []).map(e =>
          '<div style="font-size:12px;margin-bottom:3px"><b>' + esc(e.examiner_name) + '</b> = <b style="color:var(--navy)">' +
          (e.total_score === null || e.total_score === undefined ? 'belum ada nilai' : fmtNum(e.total_score)) + '</b> ' +
          (e.is_finalized ? '<span class="badge badge-green">Final</span>' : (e.item_count > 0 ? '<span class="badge badge-blue">Draf</span>' : '<span class="badge badge-gray">Belum</span>')) +
          '</div>').join('') || '<span style="color:var(--muted)">-</span>';
        return '<tr>' +
          '<td><b>' + esc(r.applicant_name) + '</b><br><span style="font-size:11.5px;color:var(--muted)">Reg. ' + esc(r.registration_number || '-') + '</span>' +
          '<br><span style="font-size:11.5px;color:var(--muted)">' + esc(r.formation_name || '-') + ' | ' + esc(r.placement_unit || '-') + '</span></td>' +
          '<td>' + esc(r.type_name) + '<br><span style="font-size:11.5px;color:var(--muted)">Standar ' + fmtNum(r.passing_standard) + '</span></td>' +
          '<td>' + exCells + '</td>' +
          '<td class="num">' + r.finalized_count + ' / ' + r.assigned_count + '</td>' +
          '<td class="num"><b>' + fmtNum(r.total_of_finalized === 0 && r.finalized_count === 0 ? null : r.total_of_finalized) + '</b></td>' +
          '<td class="num"><b style="font-size:15px;color:var(--navy)">' + (r.average_score === null || r.average_score === undefined ? '-' : fmtNum(r.average_score)) + '</b><br>' + stFinalBadge(r.average_is_final) + '</td>' +
          '<td>' + stBadge(r.status) + (r.force_finalized ? '<br><span class="badge badge-amber">Final manual</span>' : '') + '</td>' +
          '<td><div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-detail="' + r.result_id + '" data-rid="' + r.applicant_id + '" data-tid="' + r.test_type_id + '">' + icon('eye') + ' Kelola</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');
      body.innerHTML =
        '<div class="filter-bar">' +
          '<div class="field grow"><label>Cari</label><input type="text" id="sksa-q" value="' + esc(SKSA.q) + '" placeholder="Nama / reg / formasi / unit"></div>' +
          '<div class="field"><label>Jenis Test</label><select id="sksa-type"><option value="">Semua</option>' +
            types.map(t => '<option value="' + t.id + '"' + (SKSA.type === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Status</label><select id="sksa-status"><option value="">Semua</option>' +
            Object.keys(SKILLTEST_STATUS_META).map(s => '<option value="' + s + '"' + (SKSA.status === s ? ' selected' : '') + '>' + SKILLTEST_STATUS_META[s].label + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>&nbsp;</label><button type="button" class="btn btn-outline btn-sm" id="sksa-export">' + icon('download') + ' Ekspor Excel/CSV</button></div>' +
        '</div>' +
        '<div class="card">' +
          (d.data.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Pelamar</th><th>Jenis Test</th><th>Nilai Penguji</th><th class="num">Finalisasi</th><th class="num">Total</th><th class="num">Rata-Rata</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : emptyBlock('Belum ada penugasan skill test pelamar', 'Gunakan tombol "Tugaskan Penguji" untuk memulai.')) +
          '<div class="table-foot"><div></div><div id="sksa-pager"></div></div>' +
        '</div>';
      renderPager('sksa-pager', d.page, d.per_page, d.total, p => { SKSA.page = p; load(); });
      qs('#sksa-q').addEventListener('input', debounce(() => { SKSA.q = qs('#sksa-q').value.trim(); SKSA.page = 1; load(); }, 400));
      qs('#sksa-type').addEventListener('change', () => { SKSA.type = qs('#sksa-type').value; SKSA.page = 1; load(); });
      qs('#sksa-status').addEventListener('change', () => { SKSA.status = qs('#sksa-status').value; SKSA.page = 1; load(); });
      qs('#sksa-export').addEventListener('click', () => downloadFile('/api/skilltest/rekap/export?q=' + encodeURIComponent(SKSA.q) + '&test_type_id=' + encodeURIComponent(SKSA.type) + '&status=' + encodeURIComponent(SKSA.status), 'rekap-skilltest-pelamar'));
      body.querySelectorAll('button[data-detail]').forEach(b => b.addEventListener('click', () =>
        openSkilltestRowModal({ applicant_id: b.dataset.rid, test_type_id: b.dataset.tid }, types)));
    } catch (err) {
      body.innerHTML = errorBlock(err.message);
    }
  };
  await load();
}

/* Modal kelola satu baris rekap: nilai per penguji, PDF, koreksi, final manual. */
async function openSkilltestRowModal(key, types) {
  openModal({ title: 'Kelola Penilaian Pelamar', body: loadingBlock(4), wide: true });
  const load = async () => {
    try {
      const d = await api('GET', '/skilltest/rekap?per_page=5000');
      const row = (d.data || []).find(r => r.applicant_id === key.applicant_id && r.test_type_id === key.test_type_id);
      if (!row) { qs('#modal-body').innerHTML = errorBlock('Data rekap tidak ditemukan.'); return; }
      const tName = (types.find(t => t.id === key.test_type_id) || {}).name || '';
      const exRows = (row.examiners || []).map((e, i) =>
        '<tr>' +
          '<td><b>Penguji ' + (i + 1) + '</b></td>' +
          '<td>' + esc(e.examiner_name) + '</td>' +
          '<td>' + (e.is_finalized ? '<span class="badge badge-green">Final</span>' : (e.item_count > 0 ? '<span class="badge badge-blue">Draf</span>' : '<span class="badge badge-gray">Belum dinilai</span>')) +
            (e.correction_authorized ? ' <span class="badge badge-amber">Koreksi diizinkan</span>' : '') + '</td>' +
          '<td class="num"><b>' + (e.total_score === null || e.total_score === undefined ? '-' : fmtNum(e.total_score)) + '</b></td>' +
          '<td><div style="display:flex;gap:6px;flex-wrap:wrap">' +
            (e.item_count > 0 ? '<button type="button" class="btn btn-outline btn-sm" data-pdf="' + e.assignment_id + '">' + icon('download') + ' PDF</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-pdfprev="' + e.assignment_id + '">' + icon('printer') + ' Pratinjau</button>' : '') +
            (e.is_finalized && !e.correction_authorized ? '<button type="button" class="btn btn-outline btn-sm" data-authorize="' + e.score_id + '">' + icon('unlock') + ' Izinkan Koreksi</button>' : '') +
            (e.item_count === 0 && !e.is_finalized ? '<button type="button" class="btn btn-danger btn-sm" data-unassign="' + e.assignment_id + '">' + icon('trash') + ' Hapus Penugasan</button>' : '') +
          '</div></td>' +
        '</tr>').join('');
      qs('#modal-body').innerHTML =
        '<dl class="dl">' +
          '<dt>Pelamar</dt><dd><b>' + esc(row.applicant_name) + '</b> (Reg. ' + esc(row.registration_number || '-') + ')</dd>' +
          '<dt>Formasi / Unit</dt><dd>' + esc(row.formation_name || '-') + ' | ' + esc(row.placement_unit || '-') + '</dd>' +
          '<dt>Jenis Test</dt><dd>' + esc(tName) + '</dd>' +
          '<dt>Pelaksanaan (WITA)</dt><dd>' + stScheduleText(row.schedule) + '</dd>' +
          '<dt>Rata-rata</dt><dd><b style="font-size:17px;color:var(--navy)">' + (row.average_score === null || row.average_score === undefined ? '-' : fmtNum(row.average_score)) + '</b> ' + stFinalBadge(row.average_is_final) +
            ' &nbsp; Status: ' + stBadge(row.status) + '</dd>' +
        '</dl>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>No.</th><th>Penguji</th><th>Status</th><th class="num">Total</th><th>Aksi</th></tr></thead><tbody>' + exRows + '</tbody></table></div>' +
        '<div id="skrow-msg" class="form-alert hidden" style="margin-top:8px"></div>' +
        '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-outline btn-sm" id="skrow-sched">' + icon('calendar') + ' Ubah Pelaksanaan</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="skrow-add-ex">' + icon('plus') + ' Tambah Penguji</button>' +
          (row.average_is_final
            ? '<button type="button" class="btn btn-danger btn-sm" id="skrow-unforce">' + icon('unlock') + ' Batalkan FINAL Manual</button>'
            : '<button type="button" class="btn btn-danger btn-sm" id="skrow-force">' + icon('lock') + ' Tetapkan FINAL Manual</button>') +
        '</div>' +
        '<div class="form-hint">Nilai rata-rata dihitung otomatis: total nilai penguji yang telah finalisasi dibagi jumlah penguji yang telah finalisasi. Status final tercapai saat seluruh penguji yang ditugaskan telah finalisasi, atau melalui penetapan FINAL manual Superadmin dengan alasan (tercatat di Audit Log).</div>';
      const msg = qs('#skrow-msg');
      const showErr = (e) => { msg.textContent = e.message || String(e); msg.classList.remove('hidden'); };
      qs('#modal-body').querySelectorAll('button[data-pdf]').forEach(b => b.addEventListener('click', () => skilltestPdfDownload(b.dataset.pdf, b)));
      qs('#modal-body').querySelectorAll('button[data-pdfprev]').forEach(b => b.addEventListener('click', () => skilltestPdfPreview(b.dataset.pdfprev, b)));
      qs('#modal-body').querySelectorAll('button[data-authorize]').forEach(b => b.addEventListener('click', async () => {
        const reason = prompt('Alasan resmi otorisasi koreksi (wajib):');
        if (reason === null) return;
        try {
          await api('POST', '/skilltest/scores/' + b.dataset.authorize + '/authorize-correction', { reason });
          toast('Koreksi diotorisasi. Penguji dapat mengubah dan memfinalisasi ulang nilainya.', 'success');
          load();
        } catch (e) { showErr(e); }
      }));
      qs('#modal-body').querySelectorAll('button[data-unassign]').forEach(b => b.addEventListener('click', async () => {
        const okg = await askConfirm('Hapus Penugasan', 'Hapus penugasan penguji ini? Hanya penugasan tanpa nilai yang dapat dihapus.', 'Ya, Hapus', true);
        if (!okg) return;
        try {
          await api('DELETE', '/skilltest/assignments/' + b.dataset.unassign);
          toast('Penugasan dihapus.', 'success');
          load();
        } catch (e) { showErr(e); }
      }));
      qs('#skrow-sched').addEventListener('click', () => {
        const t2 = (types || []);
        openSkilltestScheduleModal(t2, { applicant_id: key.applicant_id, test_type_id: key.test_type_id }, row.schedule);
      });
      qs('#skrow-add-ex').addEventListener('click', () => openSkilltestAssignModal(types, { applicant_id: key.applicant_id, test_type_id: key.test_type_id, replace: true }));
      const forceBtn = qs('#skrow-force');
      if (forceBtn) forceBtn.addEventListener('click', async () => {
        const reason = prompt('Alasan penetapan FINAL manual (wajib, tercatat di Audit Log):');
        if (reason === null) return;
        try {
          await api('POST', '/skilltest/force-final', { applicant_id: key.applicant_id, test_type_id: key.test_type_id, is_final: true, reason });
          toast('Rekap ditetapkan FINAL manual.', 'success');
          load();
        } catch (e) { showErr(e); }
      });
      const unforceBtn = qs('#skrow-unforce');
      if (unforceBtn) unforceBtn.addEventListener('click', async () => {
        const okg = await askConfirm('Batalkan FINAL Manual', 'Batalkan penetapan FINAL manual? Rata-rata kembali mengikuti jumlah penguji finalisasi.', 'Ya, Batalkan', true);
        if (!okg) return;
        try {
          await api('POST', '/skilltest/force-final', { applicant_id: key.applicant_id, test_type_id: key.test_type_id, is_final: false });
          toast('Penetapan FINAL manual dibatalkan.', 'success');
          load();
        } catch (e) { showErr(e); }
      });
    } catch (err) {
      qs('#modal-body').innerHTML = errorBlock(err.message);
    }
  };
  await load();
}

/* Modal penugasan penguji ke pelamar + jenis test (maksimal 3 penguji). */
async function openSkilltestAssignModal(types, preset) {
  const replace = preset && preset.replace;
  try {
    const options = await api('GET', '/applicants/options');
    const exams = (await api('GET', '/exams/options')).examiners || [];
    const applicants = (await api('GET', '/applicants?per_page=60')).data || [];
    openModal({
      title: replace ? 'Tambah Penguji pada Penilaian Ini' : 'Tugaskan Penguji Skill Test',
      wide: true,
      body:
        '<div class="form-grid">' +
          '<div class="field"><label>Pelamar <span class="req">*</span></label>' +
            '<select id="as-applicant"' + (replace ? ' disabled' : '') + '>' +
            applicants.map(a => '<option value="' + a.id + '"' + (replace && preset.applicant_id === a.id ? ' selected' : '') + '>' + esc(a.full_name) + (a.registration_number ? ' - ' + esc(a.registration_number) : '') + ' (' + esc(a.formation_name || '-') + ')</option>').join('') +
            '</select><div class="form-hint">' + applicants.length + ' pelamar dimuat. Pelamar baru ditambahkan pada halaman Profil Pelamar.</div></div>' +
          '<div class="field"><label>Jenis/Kategori Skill Test <span class="req">*</span></label>' +
            '<select id="as-type"' + (replace ? ' disabled' : '') + '>' +
            types.map(t => '<option value="' + t.id + '"' + (replace && preset.test_type_id === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') +
            '</select></div>' +
        '</div>' +
        '<div class="field"><label>Pilih Penguji (maksimal 3, minimal 1) <span class="req">*</span></label>' +
          '<div id="as-examiners" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px">' +
          exams.map(e => '<label style="display:flex;gap:8px;align-items:center;padding:6px 4px;font-size:13px"><input type="checkbox" class="as-ex" value="' + e.id + '"> ' + esc(e.full_name) + (e.specialization ? ' <span style="color:var(--muted);font-size:11.5px">(' + esc(e.specialization) + ')</span>' : '') + '</label>').join('') +
          '</div><div class="form-hint">Setiap penugasan membuat lembar penilaian TERPISAH per penguji. Penguji hanya dapat mengubah lembar miliknya sendiri.</div></div>' +
        '<div class="field"><label>Catatan Penugasan</label><textarea id="as-notes" maxlength="500" placeholder="Opsional"></textarea></div>' +
        '<div id="as-error" class="form-alert hidden"></div>',
      footer:
        '<button type="button" class="btn btn-outline" id="as-cancel">Batal</button>' +
        '<button type="button" class="btn btn-primary" id="as-save">' + icon('check') + ' Simpan Penugasan</button>',
      onOpen() {
        qs('#as-cancel').addEventListener('click', closeModal);
        qs('#as-save').addEventListener('click', async () => {
          const errBox = qs('#as-error');
          errBox.classList.add('hidden');
          const exIds = Array.from(document.querySelectorAll('.as-ex:checked')).map(c => c.value);
          if (!exIds.length) { errBox.textContent = 'Pilih minimal satu penguji (maksimal 3).'; errBox.classList.remove('hidden'); return; }
          try {
            await api('POST', '/skilltest/assignments', {
              applicant_id: val('as-applicant'),
              test_type_id: val('as-type'),
              examiner_ids: exIds,
              notes: val('as-notes') || null
            });
            closeModal();
            toast('Penugasan disimpan. ' + exIds.length + ' lembar penilaian dibuat.', 'success');
            if (SKSA.tab === 'rekap') vSkilltestSA();
          } catch (e) {
            errBox.textContent = e.message;
            errBox.classList.remove('hidden');
          }
        });
      }
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* Modal pelaksanaan resmi (tanggal/jam/lokasi/ruangan) - WITA. */
async function openSkilltestScheduleModal(types, presetKey, existing) {
  try {
    const applicants = (await api('GET', '/applicants?per_page=60')).data || [];
    openModal({
      title: existing ? 'Ubah Pelaksanaan Skill Test (WITA)' : 'Atur Pelaksanaan Skill Test (WITA)',
      wide: true,
      body:
        '<div class="banner info">' + icon('clock') + '<div>Zona waktu pelaksanaan resmi: <b>WITA (Asia/Makassar)</b>. Tanggal dan jam yang diatur di sini otomatis tampil pada lembar penilaian penguji, rekapitulasi, dan laporan PDF.</div></div>' +
        '<div class="form-grid">' +
          '<div class="field"><label>Pelamar <span class="req">*</span></label><select id="sc-applicant"' + (presetKey ? ' disabled' : '') + '>' +
            applicants.map(a => '<option value="' + a.id + '"' + (presetKey && presetKey.applicant_id === a.id ? ' selected' : '') + '>' + esc(a.full_name) + (a.registration_number ? ' - ' + esc(a.registration_number) : '') + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Jenis/Kategori Skill Test <span class="req">*</span></label><select id="sc-type"' + (presetKey ? ' disabled' : '') + '>' +
            types.map(t => '<option value="' + t.id + '"' + (presetKey && presetKey.test_type_id === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Tanggal Pelaksanaan <span class="req">*</span></label><input type="date" id="sc-date" value="' + esc(existing ? existing.scheduled_date : '') + '"></div>' +
          '<div class="field"><label>Jam Mulai (WITA)</label><input type="time" id="sc-start" value="' + esc(existing ? stTime5(existing.start_time) : '') + '"></div>' +
          '<div class="field"><label>Jam Selesai (WITA)</label><input type="time" id="sc-end" value="' + esc(existing ? stTime5(existing.end_time) : '') + '"></div>' +
          '<div class="field"><label>Lokasi</label><input type="text" id="sc-loc" maxlength="150" value="' + esc(existing ? existing.location || '' : '') + '" placeholder="Contoh: Gedung Uji Kompetensi Dinkes Kukar"></div>' +
          '<div class="field"><label>Ruangan</label><input type="text" id="sc-room" maxlength="100" value="' + esc(existing ? existing.room || '' : '') + '" placeholder="Contoh: Ruang Simulasi 2"></div>' +
          '<div class="field"><label>Catatan</label><input type="text" id="sc-notes" maxlength="500" value="' + esc(existing ? existing.notes || '' : '') + '"></div>' +
        '</div>' +
        '<div id="sc-error" class="form-alert hidden"></div>',
      footer:
        '<button type="button" class="btn btn-outline" id="sc-cancel">Batal</button>' +
        '<button type="button" class="btn btn-primary" id="sc-save">' + icon('check') + ' Simpan Pelaksanaan</button>',
      onOpen() {
        qs('#sc-cancel').addEventListener('click', closeModal);
        qs('#sc-save').addEventListener('click', async () => {
          const errBox = qs('#sc-error');
          errBox.classList.add('hidden');
          try {
            await api('POST', '/skilltest/schedules', {
              applicant_id: val('sc-applicant'),
              test_type_id: val('sc-type'),
              scheduled_date: val('sc-date'),
              start_time: val('sc-start') || null,
              end_time: val('sc-end') || null,
              location: val('sc-loc') || null,
              room: val('sc-room') || null,
              notes: val('sc-notes') || null
            });
            closeModal();
            toast('Pelaksanaan disimpan (WITA). Terhubung otomatis ke lembar penilaian, rekap, dan PDF.', 'success');
            if (SKSA.tab === 'rekap') vSkilltestSA();
          } catch (e) {
            errBox.textContent = e.message;
            errBox.classList.remove('hidden');
          }
        });
      }
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* Tab instrumen: jenis test + komponen (bobot, nilai maksimal, urutan). */
async function skilltestSAInstrumen(types) {
  const body = qs('#sksa-body');
  try {
    const blocks = [];
    for (const t of types) {
      const comps = await api('GET', '/skilltest/components?test_type_id=' + encodeURIComponent(t.id));
      const rows = comps.data.map(c =>
        '<tr>' +
          '<td>' + esc(c.name) + '</td>' +
          '<td style="font-size:12px">' + esc(c.indicator || '-') + '</td>' +
          '<td class="num">' + fmtNum(c.weight) + '%</td>' +
          '<td class="num">' + fmtNum(c.max_score) + '</td>' +
          '<td class="num">' + c.order_no + '</td>' +
          '<td>' + (c.is_active ? '<span class="badge badge-green">Aktif</span>' : '<span class="badge badge-gray">Nonaktif</span>') + '</td>' +
          '<td><div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-cedit="' + c.id + '" data-t="' + t.id + '">' + icon('edit') + ' Ubah</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-cdel="' + c.id + '">' + icon('trash') + '</button>' +
          '</div></td>' +
        '</tr>').join('');
      blocks.push(
        '<div class="card"><div class="card-title">' + icon('list') + ' ' + esc(t.name) +
          ' <span class="chip ' + (Number(comps.weight_total) === 100 ? 'ok' : 'bad') + '">Total bobot komponen aktif: ' + fmtNum(comps.weight_total) + '%</span>' +
          ' <span style="margin-left:auto;display:flex;gap:6px">' +
          '<button type="button" class="btn btn-outline btn-sm" data-tedit="' + t.id + '">' + icon('edit') + ' Ubah Jenis</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-cadd="' + t.id + '">' + icon('plus') + ' Tambah Komponen</button></span></div>' +
        (t.description ? '<div style="font-size:12.5px;color:var(--text-2);margin-bottom:8px">' + esc(t.description) + ' | Standar kelulusan: <b>' + fmtNum(t.passing_standard) + '</b></div>' : '') +
        (comps.data.length
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Komponen</th><th>Indikator/Keterangan</th><th class="num">Bobot</th><th class="num">Maks</th><th class="num">Urutan</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : emptyBlock('Belum ada komponen', 'Tambahkan komponen penilaian; total bobot komponen aktif harus 100.')) +
        '</div>');
    }
    body.innerHTML =
      '<div class="banner info">' + icon('info') + '<div><b>Instrumen penilaian skill test.</b> Komponen menentukan kolom pada lembar penilaian penguji dan laporan PDF. Total bobot komponen aktif harus tepat 100 sebelum penguji dapat menyimpan nilai. Komponen yang sudah dipakai dalam penilaian tidak dapat dihapus/dinonaktifkan (menjaga integritas nilai tersimpan).</div></div>' +
      '<div style="margin-bottom:10px"><button type="button" class="btn btn-primary" id="skt-add">' + icon('plus') + ' Tambah Jenis/Kategori Skill Test</button></div>' +
      blocks.join('') +
      '<div class="form-hint" style="margin-top:8px">Rumus nilai penguji: jumlah dari (Nilai Komponen / Nilai Maksimal x Bobot). Rata-rata pelamar: total nilai seluruh penguji yang telah finalisasi dibagi jumlah penguji yang telah finalisasi.</div>';
    qs('#skt-add').addEventListener('click', () => openSkilltestTypeModal(null, types));
    body.querySelectorAll('button[data-tedit]').forEach(b => b.addEventListener('click', () => {
      const t = types.find(x => x.id === b.dataset.tedit);
      openSkilltestTypeModal(t, types);
    }));
    body.querySelectorAll('button[data-cadd]').forEach(b => b.addEventListener('click', () =>
      openSkilltestComponentModal(null, b.dataset.cadd, types)));
    body.querySelectorAll('button[data-cedit]').forEach(b => b.addEventListener('click', async () => {
      const comps = await api('GET', '/skilltest/components?test_type_id=' + encodeURIComponent(b.dataset.t));
      const c = comps.data.find(x => x.id === b.dataset.cedit);
      openSkilltestComponentModal(c, b.dataset.t, types);
    }));
    body.querySelectorAll('button[data-cdel]').forEach(b => b.addEventListener('click', async () => {
      const okg = await askConfirm('Hapus Komponen', 'Hapus komponen penilaian ini? Komponen yang sudah dipakai dalam penilaian akan ditolak sistem.', 'Ya, Hapus', true);
      if (!okg) return;
      try {
        await api('DELETE', '/skilltest/components/' + b.dataset.cdel);
        toast('Komponen dihapus.', 'success');
        vSkilltestSA();
      } catch (e) { toast(e.message, 'error'); }
    }));
  } catch (err) {
    body.innerHTML = errorBlock(err.message);
  }
}

function openSkilltestTypeModal(type, types) {
  openModal({
    title: type ? 'Ubah Jenis Skill Test' : 'Tambah Jenis/Kategori Skill Test',
    body:
      '<div class="field"><label>Kode (unik) <span class="req">*</span></label><input type="text" id="ty-code" maxlength="40" value="' + esc(type ? type.code : '') + '"' + (type ? ' disabled' : '') + ' placeholder="Contoh: PRAKTIK-KLINIS"></div>' +
      '<div class="field"><label>Nama <span class="req">*</span></label><input type="text" id="ty-name" maxlength="120" value="' + esc(type ? type.name : '') + '" placeholder="Contoh: Praktik Klinis"></div>' +
      '<div class="field"><label>Deskripsi</label><textarea id="ty-desc" maxlength="500">' + esc(type ? type.description || '' : '') + '</textarea></div>' +
      '<div class="form-grid">' +
        '<div class="field"><label>Standar Kelulusan (0-100) <span class="req">*</span></label><input type="number" id="ty-pass" min="0" max="100" step="0.01" value="' + (type ? type.passing_standard : 75) + '"></div>' +
        '<div class="field"><label>Urutan</label><input type="number" id="ty-order" value="' + (type ? type.order_no : (types.length + 1)) + '"></div>' +
      '</div>' +
      '<div id="ty-error" class="form-alert hidden"></div>',
    footer:
      '<button type="button" class="btn btn-outline" id="ty-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="ty-save">Simpan</button>',
    onOpen() {
      qs('#ty-cancel').addEventListener('click', closeModal);
      qs('#ty-save').addEventListener('click', async () => {
        const errBox = qs('#ty-error');
        errBox.classList.add('hidden');
        try {
          await api('POST', '/skilltest/types', {
            id: type ? type.id : null,
            code: val('ty-code'),
            name: val('ty-name'),
            description: val('ty-desc') || null,
            passing_standard: Number(val('ty-pass') || 75),
            order_no: parseInt(val('ty-order'), 10) || 1,
            is_active: true
          });
          closeModal();
          toast('Jenis skill test disimpan.', 'success');
          vSkilltestSA();
        } catch (e) {
          errBox.textContent = e.message;
          errBox.classList.remove('hidden');
        }
      });
    }
  });
}

function openSkilltestComponentModal(comp, typeId, types) {
  const t = types.find(x => x.id === typeId) || {};
  openModal({
    title: (comp ? 'Ubah Komponen' : 'Tambah Komponen') + ' - ' + (t.name || ''),
    body:
      '<div class="field"><label>Nama Komponen <span class="req">*</span></label><input type="text" id="cp-name" maxlength="150" value="' + esc(comp ? comp.name : '') + '" placeholder="Contoh: Teknik Prosedur"></div>' +
      '<div class="field"><label>Indikator/Keterangan</label><textarea id="cp-ind" maxlength="1000" placeholder="Indikator keterampilan yang diamati penguji">' + esc(comp ? comp.indicator || '' : '') + '</textarea></div>' +
      '<div class="form-grid">' +
        '<div class="field"><label>Nilai Maksimal <span class="req">*</span></label><input type="number" id="cp-max" min="0.01" step="0.01" value="' + (comp ? comp.max_score : 100) + '"></div>' +
        '<div class="field"><label>Bobot (%) <span class="req">*</span></label><input type="number" id="cp-weight" min="0.01" max="100" step="0.01" value="' + (comp ? comp.weight : 20) + '"></div>' +
        '<div class="field"><label>Urutan</label><input type="number" id="cp-order" value="' + (comp ? comp.order_no : 1) + '"></div>' +
      '</div>' +
      '<div id="cp-error" class="form-alert hidden"></div>',
    footer:
      '<button type="button" class="btn btn-outline" id="cp-cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="cp-save">Simpan</button>',
    onOpen() {
      qs('#cp-cancel').addEventListener('click', closeModal);
      qs('#cp-save').addEventListener('click', async () => {
        const errBox = qs('#cp-error');
        errBox.classList.add('hidden');
        try {
          await api('POST', '/skilltest/components', {
            id: comp ? comp.id : null,
            test_type_id: typeId,
            name: val('cp-name'),
            indicator: val('cp-ind') || null,
            max_score: Number(val('cp-max')),
            weight: Number(val('cp-weight')),
            order_no: parseInt(val('cp-order'), 10) || 1,
            is_active: true
          });
          closeModal();
          toast('Komponen penilaian disimpan.', 'success');
          vSkilltestSA();
        } catch (e) {
          errBox.textContent = e.message;
          errBox.classList.remove('hidden');
        }
      });
    }
  });
}
