import PDFDocument from 'pdfkit';

function formatDate(d) {
  if (!d) return '';
  if (d instanceof Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return String(d).slice(0, 10);
}

/**
 * Generates A4 Landscape Hall Door Sheet PDF — one page per room
 * showing visual bench layout diagram, register numbers & color-coded Conflict Groups.
 */
export function buildHallDoorSheetPdf(data, res) {
  const doc = new PDFDocument({ layout: 'landscape', size: 'A4', margin: 28 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="hall-door-sheet-${formatDate(data.session.examDate)}.pdf"`);
  doc.pipe(res);

  const pageW = doc.page.width - 56;
  const rooms = data.rooms.filter((r) => r.assignedCount > 0);

  if (rooms.length === 0) {
    doc.fontSize(16).text('No allocated students to display.', 40, 80);
    doc.end();
    return;
  }

  rooms.forEach((room, roomIdx) => {
    if (roomIdx > 0) doc.addPage();

    // Header band
    doc.rect(28, 24, pageW, 56).fill('#0F172A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15)
      .text(`VJCET — HALL DOOR SEATING CHART`, 40, 34);
    doc.font('Helvetica').fontSize(9.5).fillColor('#CBD5E1')
      .text(`${data.session.name}  |  Date: ${formatDate(data.session.examDate)}  |  Slot: ${data.session.slot}  |  Report: ${String(data.session.reportingTime).slice(0, 5)}`, 40, 56);

    doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF')
      .text(room.roomNumber, pageW - 140, 34, { width: 155, align: 'right' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#94A3B8')
      .text(`${room.blockName} · Floor ${room.floor === 0 ? 'G' : room.floor} · ${room.assignedCount}/${room.usableSeats}`, pageW - 190, 58, { width: 205, align: 'right' });

    // Legend strip (bundles)
    let lx = 28;
    const ly = 90;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('SUBJECTS / CONFLICT GROUPS:', lx, ly + 4);
    lx += 140;
    for (const b of room.bundles) {
      doc.roundedRect(lx, ly, 102, 16, 4).fill(b.colorHex || '#4F46E5');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5)
        .text(`${b.shortName} (${b.subjectCode}): ${b.count}`, lx + 5, ly + 4, { width: 92, align: 'center' });
      lx += 108;
      if (lx > pageW - 80) break;
    }

    // Front of room bar
    const frontY = 114;
    doc.roundedRect(28, frontY, pageW, 18, 3).fill('#E2E8F0');
    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8)
      .text('FRONT OF ROOM — BLACKBOARD / INVIGILATOR DESK', 28, frontY + 5, { width: pageW, align: 'center' });

    // Visual Grid
    const gridTop = 144;
    const gridH = doc.page.height - gridTop - 36;
    const cols = room.numColumns;
    const rows = room.rowsPerCol;
    const cap = room.benchCapacity;
    const colGap = 14;
    const colW = (pageW - colGap * (cols - 1)) / cols;
    const rowGap = 6;
    const cellH = Math.min(54, (gridH - 18 - rowGap * (rows - 1)) / rows);
    const seatGap = 3;
    const seatW = (colW - seatGap * (cap - 1) - 22) / cap;

    for (let c = 0; c < cols; c++) {
      const cx = 28 + c * (colW + colGap);
      const colRows = Number(room.colRowCounts?.[String(c)] ?? room.colRowCounts?.[c] ?? rows);
      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8)
        .text(`COLUMN ${c + 1} (${colRows} rows)`, cx, gridTop, { width: colW, align: 'center' });

      for (let r = 0; r < colRows; r++) {
        const ry = gridTop + 14 + r * (cellH + rowGap);
        // Row label box
        doc.roundedRect(cx, ry, 19, cellH, 3).fill('#F1F5F9');
        doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.5)
          .text(`R${r + 1}`, cx, ry + cellH / 2 - 4, { width: 19, align: 'center' });

        for (let p = 1; p <= cap; p++) {
          const sx = cx + 22 + (p - 1) * (seatW + seatGap);
          const seat = room.seats.find((s) => s.colIndex === c && s.rowIndex === r && s.seatPos === p);

          if (!seat || seat.status !== 'OK') {
            doc.roundedRect(sx, ry, seatW, cellH, 3).lineWidth(0.7).fillAndStroke('#FFF1F2', '#FDA4AF');
            doc.fillColor('#BE123C').font('Helvetica-Bold').fontSize(6.5)
              .text(seat?.status || 'N/A', sx, ry + cellH / 2 - 3, { width: seatW, align: 'center' });
          } else if (!seat.occupant) {
            doc.roundedRect(sx, ry, seatW, cellH, 3).lineWidth(0.6).fillAndStroke('#FFFFFF', '#CBD5E1');
            doc.fillColor('#94A3B8').font('Helvetica').fontSize(6.5)
              .text('EMPTY', sx, ry + cellH / 2 - 3, { width: seatW, align: 'center' });
          } else {
            const occ = seat.occupant;
            doc.roundedRect(sx, ry, seatW, cellH, 3).fill(occ.displayColor || '#4F46E5');
            doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(cap === 3 ? 6.5 : 7.5)
              .text(occ.register_no, sx + 2, ry + cellH * 0.25, { width: seatW - 4, align: 'center' });
            doc.font('Helvetica').fontSize(6.5).fillColor('#F8FAFC')
              .text(
                `${occ.subject_short_name}${occ.special_needs !== 'NONE' ? ' *' : ''}`,
                sx + 2,
                ry + cellH * 0.56,
                { width: seatW - 4, align: 'center' }
              );
          }
        }
      }
    }

    // Footer
    doc.fillColor('#64748B').font('Helvetica').fontSize(7)
      .text(
        `Generated by ExamSeatX · Snapshot: ${data.sourceLabel} · * denotes MOBILITY/SCRIBE accommodation`,
        28,
        doc.page.height - 24,
        { width: pageW, align: 'center' }
      );
  });

  doc.end();
}
