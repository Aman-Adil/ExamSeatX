import PDFDocument from 'pdfkit';

function formatDate(d) {
  if (!d) return '';
  if (d instanceof Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return String(d).slice(0, 10);
}

/**
 * Generates A4 Portrait Invigilator Attendance Sheet PDF.
 * Columns: Sl#, Seat, Register No, Student Name, Subject Code, Answer Booklet Barcode, Signature.
 */
export function buildAttendanceSheetPdf(data, res) {
  const doc = new PDFDocument({ layout: 'portrait', size: 'A4', margin: 32 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="attendance-sheet-${formatDate(data.session.examDate)}.pdf"`);
  doc.pipe(res);

  const pageW = doc.page.width - 64;
  const cols = [
    { label: '#', w: 24 },
    { label: 'Seat', w: 50 },
    { label: 'Register No', w: 78 },
    { label: 'Student Name', w: 120 },
    { label: 'Subject', w: 58 },
    { label: 'Answer Booklet Barcode', w: 118 },
    { label: 'Signature', w: pageW - 448 },
  ];

  const drawHeader = (room) => {
    doc.rect(32, 26, pageW, 50).fill('#0F172A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13)
      .text('VJCET — INVIGILATOR ATTENDANCE SHEET', 44, 35);
    doc.font('Helvetica').fontSize(8.5).fillColor('#CBD5E1')
      .text(`${data.session.name} · ${formatDate(data.session.examDate)} (${data.session.slot})`, 44, 54);
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#FFFFFF')
      .text(room.roomNumber, pageW - 100, 38, { width: 120, align: 'right' });
    doc.font('Helvetica').fontSize(7.5).fillColor('#94A3B8')
      .text(`${room.blockName} · Present: ____ / ${room.assignedCount}`, pageW - 140, 58, { width: 160, align: 'right' });

    let x = 32;
    const y = 86;
    doc.rect(32, y, pageW, 20).fill('#E2E8F0');
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.5);
    for (const c of cols) {
      doc.text(c.label, x + 3, y + 6, { width: c.w - 6 });
      x += c.w;
    }
    return y + 20;
  };

  const rooms = data.rooms.filter((r) => r.assignedCount > 0);
  if (rooms.length === 0) {
    doc.fontSize(14).text('No allocated students found.', 40, 80);
    doc.end();
    return;
  }

  rooms.forEach((room, roomIdx) => {
    if (roomIdx > 0) doc.addPage();
    const list = room.seats
      .filter((s) => s.occupant)
      .map((s) => ({ seatLabel: s.label, ...s.occupant }))
      .sort((a, b) => a.register_no.localeCompare(b.register_no));

    let y = drawHeader(room);
    const rowH = 22;

    list.forEach((st, idx) => {
      if (y + rowH > doc.page.height - 76) {
        doc.addPage();
        y = drawHeader(room);
      }

      if (idx % 2 === 1) doc.rect(32, y, pageW, rowH).fill('#F8FAFC');
      doc.rect(32, y, pageW, rowH).lineWidth(0.4).stroke('#CBD5E1');

      let x = 32;
      const values = [
        String(idx + 1),
        st.seatLabel,
        st.register_no,
        st.full_name,
        st.subject_code,
        '', // blank Answer Booklet Barcode
        '', // blank Signature
      ];

      values.forEach((val, ci) => {
        if (ci > 0) {
          doc.moveTo(x, y).lineTo(x, y + rowH).lineWidth(0.35).stroke('#CBD5E1');
        }
        doc.fillColor('#0F172A')
          .font(ci === 2 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(ci === 3 ? 7.2 : 7.5)
          .text(val, x + 3, y + 7, { width: cols[ci].w - 6, ellipsis: true });
        x += cols[ci].w;
      });
      y += rowH;
    });

    // Invigilator sign-off footer
    const footY = Math.min(doc.page.height - 58, y + 18);
    doc.font('Helvetica').fontSize(8).fillColor('#334155')
      .text('Absent Register Nos: __________________________________________________________________________', 32, footY);
    doc.text('Invigilator Name & Signature: _______________________________     Chief Superintendent: _____________________', 32, footY + 20);
  });

  doc.end();
}
