/**
 * TEST-SKILL - Verifikasi Master Data Kompetensi & Skill
 *
 * Memeriksa hasil penerapan db/seed-master-kompetensi.sql pada database yang
 * ditunjuk DATABASE_URL (gunakan DATABASE_URL OWNER dari Neon Console).
 * Aman dijalankan kapan pun (read-only).
 *
 * Pemeriksaan:
 *   1. Jumlah skill, kompetensi, komponen skill, dan indikator.
 *   2. Seluruh skill aktif memiliki total bobot komponen tepat 100.00.
 *   3. Seluruh kompetensi aktif memiliki lima indikator standar (urutan 1-5).
 *   4. Indikator non-standar tersisa (harus 0 kecuali dirujuk riwayat penilaian).
 *   5. Setiap skill memiliki kategori (profesi).
 *
 * Cara pakai:
 *   cd api
 *   npm run verify:master
 */
'use strict';
const path = require('path');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const { pool, q, q1 } = require('../lib/db');

const STANDAR = ['belum dinilai', 'belum kompeten', 'perlu pembinaan', 'kompeten', 'sangat kompeten'];

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[verify] DATABASE_URL belum diatur.');
    process.exit(1);
  }

  let fail = 0;
  const counts = await q1(
    `SELECT
       (SELECT count(*)::int FROM skills WHERE deleted_at IS NULL)       AS skills,
       (SELECT count(*)::int FROM competencies WHERE deleted_at IS NULL) AS competencies,
       (SELECT count(*)::int FROM skill_competencies)                    AS components,
       (SELECT count(*)::int FROM competency_indicators)                 AS indicators`
  );
  console.log('[verify] Jumlah master data:');
  console.log(`[verify]   - Skill (kategori kompetensi) : ${counts.skills}`);
  console.log(`[verify]   - Kompetensi                  : ${counts.competencies}`);
  console.log(`[verify]   - Komponen skill              : ${counts.components}`);
  console.log(`[verify]   - Indikator kompetensi        : ${counts.indicators}`);

  // 2) Total bobot per skill
  const badWeight = await q(
    `SELECT s.code, s.name, round(sum(sc.weight),2) AS total, count(*) AS n
     FROM skills s JOIN skill_competencies sc ON sc.skill_id = s.id
     WHERE s.deleted_at IS NULL
     GROUP BY s.id, s.code, s.name
     HAVING round(sum(sc.weight),2) <> 100`
  );
  if (badWeight.length) {
    fail++;
    console.error(`[verify] GAGAL: ${badWeight.length} skill memiliki total bobot != 100:`);
    badWeight.forEach(r => console.error(`         ${r.code} ${r.name} = ${r.total} (${r.n} komponen)`));
  } else {
    console.log('[verify] OK: total bobot seluruh skill tepat 100.00.');
  }

  // 2b) Skill tanpa komponen
  const emptySkill = await q(
    `SELECT s.code, s.name FROM skills s
     WHERE s.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM skill_competencies sc WHERE sc.skill_id = s.id)`
  );
  if (emptySkill.length) {
    fail++;
    console.error(`[verify] GAGAL: ${emptySkill.length} skill tanpa komponen kompetensi: ${emptySkill.map(r => r.code).join(', ')}`);
  } else {
    console.log('[verify] OK: semua skill memiliki komponen kompetensi.');
  }

  // 3) Kompetensi tanpa indikator standar lengkap
  const badInd = await q(
    `SELECT c.code, count(*)::int AS n_std
     FROM competencies c
     LEFT JOIN competency_indicators i ON i.competency_id = c.id AND lower(i.name) = ANY($1)
     WHERE c.deleted_at IS NULL
     GROUP BY c.id, c.code HAVING count(i.id) < 5`,
    [STANDAR]
  );
  if (badInd.length) {
    fail++;
    console.error(`[verify] GAGAL: ${badInd.length} kompetensi belum memiliki 5 indikator standar (contoh: ${badInd.slice(0, 5).map(r => r.code).join(', ')})`);
  } else {
    console.log('[verify] OK: seluruh kompetensi aktif memiliki 5 indikator standar.');
  }

  // 4) Indikator non-standar
  const nonStd = await q1(
    `SELECT count(*)::int AS n FROM competency_indicators
     WHERE lower(name) <> ALL($1)
       AND NOT EXISTS (SELECT 1 FROM exam_assessments a WHERE a.checklist_state ? competency_indicators.id::text)`,
    [STANDAR]
  );
  if (nonStd.n > 0) {
    fail++;
    console.error(`[verify] GAGAL: masih ada ${nonStd.n} indikator non-standar yang tidak dirujuk penilaian.`);
  } else {
    console.log('[verify] OK: tidak ada indikator non-standar tersisa.');
  }

  // 5) Skill tanpa kategori
  const noCat = await q1(
    `SELECT count(*)::int AS n FROM skills WHERE deleted_at IS NULL AND (category IS NULL OR btrim(category) = '')`
  );
  if (noCat.n > 0) {
    fail++;
    console.error(`[verify] GAGAL: ${noCat.n} skill tanpa kategori profesi.`);
  } else {
    console.log('[verify] OK: semua skill memiliki kategori profesi.');
  }

  // Distribusi per profesi
  const dist = await q(
    `SELECT category, count(*)::int AS skills,
            (SELECT count(*)::int FROM skill_competencies sc JOIN skills s2 ON s2.id = sc.skill_id
              WHERE s2.category = s.category AND s2.deleted_at IS NULL) AS components
     FROM skills s WHERE s.deleted_at IS NULL GROUP BY category ORDER BY category`
  );
  console.log('[verify] Distribusi skill per profesi:');
  dist.forEach(r => console.log(`[verify]   - ${r.category}: ${r.skills} skill, ${r.components} komponen`));

  await pool.end();
  if (fail) {
    console.error(`[verify] HASIL: ${fail} pemeriksaan GAGAL. Periksa di atas.`);
    process.exit(1);
  }
  console.log('[verify] HASIL: semua pemeriksaan LOLOS.');
}

main().catch(err => {
  console.error('[verify] GAGAL:', err.message);
  process.exit(1);
});
