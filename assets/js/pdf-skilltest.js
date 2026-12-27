/* ==========================================================================
   TEST-SKILL - Generator Laporan PDF Individual Skill Test Pelamar
   --------------------------------------------------------------------------
   Satu penguji x satu pelamar = satu laporan PDF (Berita Acara / Lembar
   Hasil Penilaian Skill Test), kertas A4 portrait, layout administrasi
   pemerintahan. Seluruh isi diambil langsung dari data tersimpan di
   database (ts_skilltest_pdf_data) - tanpa data diketik ulang.

   Output: Blob PDF siap diunduh/dicetak.
   Nama file: SKILLTEST_<NamaPelamar>_<NamaPenguji>.pdf

   Ketergantungan (vendored):
     assets/js/vendor/jspdf.umd.min.js         (window.jspdf.jsPDF)
     assets/js/vendor/jspdf.plugin.autotable.min.js
   ========================================================================== */
'use strict';

(function () {
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  function parseDateOnly(v) {
    if (!v) return null;
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function longDate(v) {
    const d = parseDateOnly(v);
    if (!d) return null;
    return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear();
  }
  function dayName(v) {
    const d = parseDateOnly(v);
    if (!d) return null;
    return HARI[d.getDay()];
  }
  function hhmm(v) {
    if (!v) return null;
    return String(v).slice(0, 5);
  }
  function sanitizeFilename(s) {
    return String(s || '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/_{2,}/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
  }
  function fmtNum(n, dec) {
    if (n === null || n === undefined || isNaN(Number(n))) return '-';
    return Number(n).toLocaleString('id-ID', { minimumFractionDigits: dec === undefined ? 2 : dec, maximumFractionDigits: dec === undefined ? 2 : dec });
  }

  let logoDataUrl = null;
  async function getLogo() {
    if (logoDataUrl !== null) return logoDataUrl;
    try {
      const res = await fetch('assets/images/logo-pdf.png');
      if (!res.ok) throw new Error('logo tidak tersedia');
      const blob = await res.blob();
      logoDataUrl = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => resolve(null);
        fr.readAsDataURL(blob);
      });
    } catch (_) { logoDataUrl = null; }
    return logoDataUrl;
  }

  async function generate(data) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const W = 210, ML = 15, MR = 15, CW = W - ML - MR;
    const agency = (data.agency || 'DINAS KESEHATAN KABUPATEN KUTAI KARTANEGARA').toUpperCase();
    const ap = data.applicant || {};
    const tt = data.test_type || {};
    const sc = data.schedule || {};
    const ex = data.examiner || {};
    const sh = data.sheet || null;
    const res = data.result || {};
    const items = Array.isArray(data.items) ? data.items : [];

    const isFinalAvg = res.average_is_final === true;
    const sheetFinal = !!(sh && sh.is_finalized);
    const provisional = !isFinalAvg;

    /* ---------- Kop surat ---------- */
    let y = 12;
    const logo = await getLogo();
    if (logo) {
      try { doc.addImage(logo, 'PNG', ML, y - 2, 16, 16); } catch (_) { /* lanjut tanpa logo */ }
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
    doc.text(agency, W / 2, y + 4, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    doc.text('Platform TEST-SKILL - Pengelolaan dan Pelaksanaan Uji Kompetensi SDM Kesehatan', W / 2, y + 9.5, { align: 'center' });
    doc.setLineWidth(0.7); doc.line(ML, y + 13, W - MR, y + 13);
    doc.setLineWidth(0.2); doc.line(ML, y + 14.3, W - MR, y + 14.3);

    /* ---------- Judul ---------- */
    y += 22;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
    doc.text('BERITA ACARA / LEMBAR HASIL PENILAIAN SKILL TEST', W / 2, y, { align: 'center' });
    y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5);
    doc.text('Jenis/Kategori: ' + (tt.name || '-'), W / 2, y, { align: 'center' });
    y += 3;

    /* ---------- Watermark SEMENTARA ---------- */
    if (provisional || !sheetFinal) {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.08 }));
      doc.setFont('helvetica', 'bold'); doc.setFontSize(60);
      doc.setTextColor(200, 30, 30);
      doc.text('SEMENTARA', W / 2, 170, { align: 'center', angle: 32 });
      doc.setTextColor(0, 0, 0);
      doc.restoreGraphicsState();
    }

    /* ---------- A. Identitas Pelamar ---------- */
    const secTitle = (t) => {
      y += 6;
      if (y > 250) { doc.addPage(); y = 20; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
      doc.text(t, ML, y);
      y += 2.5;
    };
    const kvTable = (rows) => {
      doc.autoTable({
        startY: y,
        margin: { left: ML, right: MR },
        theme: 'plain',
        styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 1.4, textColor: [30, 35, 45], lineWidth: 0 },
        columnStyles: {
          0: { cellWidth: 44, fontStyle: 'normal', textColor: [90, 100, 115] },
          1: { cellWidth: 6 },
          2: { cellWidth: 'auto', fontStyle: 'bold' }
        },
        body: rows,
        didDrawPage: () => {},
        rowPageBreak: 'avoid'
      });
      y = doc.lastAutoTable.finalY;
    };

    secTitle('A. IDENTITAS PELAMAR');
    kvTable([
      ['Nama Lengkap', ':', (ap.full_name || '-') + (ap.academic_title ? ', ' + ap.academic_title : '')],
      ['Nomor Registrasi', ':', ap.registration_number || '-'],
      ['NIK', ':', ap.nik || '-'],
      ['Formasi/Jabatan Dilamar', ':', (ap.formation_name || ap.formation_code || '-')],
      ['Profesi', ':', ap.profession || '-'],
      ['Unit Penempatan', ':', ap.placement_unit || '-']
    ]);

    secTitle('B. PELAKSANAAN');
    const hari = dayName(sc.scheduled_date) || '-';
    const tgl = longDate(sc.scheduled_date);
    const jam = (hhmm(sc.start_time) || '..') + ' - ' + (hhmm(sc.end_time) || '..') + ' WITA';
    kvTable([
      ['Hari/Tanggal', ':', (hari !== '-' ? hari + ', ' : '') + (tgl || '-') + ' (WITA)'],
      ['Waktu', ':', jam],
      ['Tempat/Lokasi', ':', sc.location || '-'],
      ['Ruangan', ':', sc.room || '-'],
      ['Jenis/Kategori Skill Test', ':', tt.name || '-']
    ]);

    secTitle('C. IDENTITAS PENGUJI');
    kvTable([
      ['Nama Lengkap Penguji', ':', ex.name || '-'],
      ['Jabatan/Profesi Penguji', ':', ex.specialization || '-'],
      ['NIP/No. Penguji', ':', ex.employee_no || '-'],
      ['Nomor Urut Penguji', ':', 'Penguji ' + (ex.examiner_no || '-') + ' dari maksimal 3 penguji']
    ]);

    /* ---------- D. Rincian Penilaian ---------- */
    secTitle('D. RINCIAN PENILAIAN');
    const head = [['No.', 'Komponen Penilaian', 'Indikator/Keterangan', 'Nilai']];
    const body = items.map((it, i) => [
      String(i + 1),
      it.component_name || '-',
      (it.indicator ? it.indicator : '-') + (it.notes ? '\nCatatan: ' + it.notes : ''),
      fmtNum(it.score, 2) + ' / ' + fmtNum(it.max_score, 0)
    ]);
    doc.autoTable({
      startY: y,
      margin: { left: ML, right: MR },
      head,
      body: body.length ? body : [['-', 'Belum ada nilai komponen tersimpan', '-', '-']],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.6, textColor: [30, 35, 45], lineColor: [140, 148, 160], lineWidth: 0.15, valign: 'top' },
      headStyles: { fillColor: [11, 36, 71], textColor: [255, 255, 255], fontSize: 9, fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 52 },
        2: { cellWidth: 'auto', fontSize: 8.5, textColor: [70, 78, 92] },
        3: { cellWidth: 22, halign: 'center' }
      },
      rowPageBreak: 'avoid'
    });
    y = doc.lastAutoTable.finalY + 2;
    doc.autoTable({
      startY: y,
      margin: { left: ML, right: MR },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9.2, cellPadding: 1.6, lineColor: [140, 148, 160], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: CW - 32, halign: 'right', fontStyle: 'bold', fillColor: [238, 242, 247] },
        1: { cellWidth: 32, halign: 'center', fontStyle: 'bold', fillColor: [238, 242, 247] }
      },
      body: [[
        'TOTAL NILAI PENGUJI (Skala 0-100)',
        fmtNum(sh && sh.total_score !== null && sh.total_score !== undefined ? sh.total_score : null, 2)
      ]]
    });
    y = doc.lastAutoTable.finalY + 2.5;
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8);
    doc.text('Rumus nilai akhir penguji: jumlah dari (Nilai Komponen / Nilai Maksimal Komponen x Bobot Komponen) untuk seluruh komponen instrumen.',
      ML, y, { maxWidth: CW });

    /* ---------- E. Kesimpulan ---------- */
    secTitle('E. KESIMPULAN PENILAIAN / CATATAN PENGUJI');
    const notes = (sh && sh.notes) ? sh.notes : '-';
    const avgText = (res.average_score === null || res.average_score === undefined)
      ? 'Belum tersedia (belum ada penguji yang finalisasi).'
      : fmtNum(res.average_score, 2) + '  (' + (isFinalAvg ? 'NILAI FINAL' : 'NILAI SEMENTARA') + ')';
    const rekapRows = [
      ['Nilai rata-rata seluruh penguji yang telah finalisasi', avgText],
      ['Jumlah penguji finalisasi / ditugaskan', (res.finalized_count || 0) + ' dari ' + (res.assigned_count || 0) + ' penguji'],
      ['Standar kelulusan jenis test ini', fmtNum(res.passing_standard, 2)]
    ];
    if (isFinalAvg) {
      rekapRows.push(['Hasil akhir', res.final_outcome === 'kompeten' ? 'KOMPETEN' : 'BELUM KOMPETEN']);
    }
    rekapRows.push(['Status lembar penilaian ini', sheetFinal ? 'FINAL (terkunci)' : 'DRAF / BELUM DIFINALISASI']);
    doc.autoTable({
      startY: y,
      margin: { left: ML, right: MR },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.6, lineColor: [140, 148, 160], lineWidth: 0.15, valign: 'top' },
      columnStyles: { 0: { cellWidth: 78, textColor: [90, 100, 115] }, 1: { cellWidth: 'auto', fontStyle: 'bold' } },
      body: rekapRows
    });
    y = doc.lastAutoTable.finalY + 3;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    const conclLines = doc.splitTextToSize('Kesimpulan/Catatan: ' + notes, CW);
    // kotak kesimpulan
    const boxH = Math.max(14, conclLines.length * 5 + 5);
    if (y + boxH > 275) { doc.addPage(); y = 20; }
    doc.setLineWidth(0.3); doc.rect(ML, y, CW, boxH);
    doc.text(conclLines, ML + 2.5, y + 5);
    y += boxH;

    /* ---------- F. Tanda tangan ---------- */
    y += 8;
    if (y > 235) { doc.addPage(); y = 25; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    const ttdDate = (sc.location ? sc.location : '....................') + ', ' + (tgl || '....................');
    doc.text('Tempat, tanggal: ' + ttdDate, W - MR, y, { align: 'right' });
    y += 6;
    doc.text('Penguji,', W - MR - 30, y, { align: 'center' });
    y += 22; // ruang tanda tangan basah
    doc.setFont('helvetica', 'bold');
    doc.text('( ' + (ex.name || '....................................').toUpperCase() + ' )', W - MR - 30, y, { align: 'center' });
    y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text('NIP/No. Penguji: ' + (ex.employee_no || '-'), W - MR - 30, y, { align: 'center' });

    /* ---------- Footer setiap halaman ---------- */
    const pages = doc.internal.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFontSize(7.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(110, 118, 130);
      doc.text('Dicetak dari Platform TEST-SKILL pada ' + (data.generated_at || '-') + ' - dokumen mencerminkan data penilaian tersimpan.',
        ML, 289);
      doc.text('Halaman ' + p + '/' + pages, W - MR, 289, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    }

    const filename = 'SKILLTEST_' + sanitizeFilename(ap.full_name || 'PELAMAR') + '_' + sanitizeFilename(ex.name || 'PENGUJI') + '.pdf';
    return { blob: doc.output('blob'), filename };
  }

  async function download(data) {
    const out = await generate(data);
    const url = URL.createObjectURL(out.blob);
    const a = document.createElement('a');
    a.href = url; a.download = out.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
    return out.filename;
  }

  async function preview(data) {
    const out = await generate(data);
    const url = URL.createObjectURL(out.blob);
    const w = window.open(url, '_blank');
    if (!w) {
      const a = document.createElement('a');
      a.href = url; a.target = '_blank';
      document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 60000);
    return out.filename;
  }

  window.TS_SKILLTEST_PDF = { generate, download, preview };
})();
