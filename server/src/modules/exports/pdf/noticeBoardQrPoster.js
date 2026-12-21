import PDFDocument from 'pdfkit';
import { generateQrBuffer } from '../qrHelper.js';

function formatDate(d) {
  if (!d) return '';
  if (d instanceof Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return String(d).slice(0, 10);
}

/**
 * Generates A4 Portrait Notice Board QR Poster PDF
 * linking straight to the zero-login Student Exam-Day Lookup page.
 */
export async function buildNoticeBoardQrPosterPdf(data, lookupUrl, res) {
  const qrBuffer = await generateQrBuffer(lookupUrl, 360);

  const doc = new PDFDocument({ layout: 'portrait', size: 'A4', margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="qr-poster-${formatDate(data.session.examDate)}.pdf"`);
  doc.pipe(res);

  const pageW = doc.page.width - 80;

  // Outer card border
  doc.roundedRect(36, 36, doc.page.width - 72, doc.page.height - 72, 16)
    .lineWidth(2).stroke('#4F46E5');

  // Top Indigo Banner
  doc.roundedRect(36, 36, doc.page.width - 72, 118, 16).fill('#312E81');
  doc.fillColor('#C7D2FE').font('Helvetica-Bold').fontSize(11)
    .text('VISWAJYOTHI COLLEGE OF ENGINEERING AND TECHNOLOGY', 40, 58, { width: pageW, align: 'center' });
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(26)
    .text('FIND YOUR EXAM SEAT', 40, 82, { width: pageW, align: 'center' });
  doc.fillColor('#E0E7FF').font('Helvetica').fontSize(12)
    .text('Scan QR Code with your phone — No Login Required', 40, 118, { width: pageW, align: 'center' });

  // Session Details Box
  doc.roundedRect(70, 184, doc.page.width - 140, 104, 10).fill('#F8FAFC');
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(15)
    .text(data.session.name, 84, 200, { width: doc.page.width - 168, align: 'center' });
  doc.font('Helvetica').fontSize(12).fillColor('#334155')
    .text(`Date: ${formatDate(data.session.examDate)}   |   Slot: ${data.session.slot}`, 84, 228, { width: doc.page.width - 168, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#4F46E5')
    .text(`Reporting Time: ${String(data.session.reportingTime).slice(0, 5)}   ·   Exam: ${String(data.session.startTime).slice(0, 5)} – ${String(data.session.endTime).slice(0, 5)}`, 84, 254, { width: doc.page.width - 168, align: 'center' });

  // QR Code Box
  const qrSize = 250;
  const qrX = (doc.page.width - qrSize) / 2;
  const qrY = 324;
  doc.roundedRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 14)
    .lineWidth(1.5).fillAndStroke('#FFFFFF', '#CBD5E1');
  doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });

  // Direct link & instructions
  doc.fillColor('#475569').font('Helvetica').fontSize(10)
    .text(lookupUrl, 40, qrY + qrSize + 34, { width: pageW, align: 'center' });

  const modeHint =
    data.session.lookupVerificationMode === 'DOB'
      ? 'Enter your Register Number + Date of Birth (YYYY-MM-DD)'
      : 'Enter your Register Number + the Session Access Code announced by your Exam Cell';

  doc.roundedRect(70, qrY + qrSize + 64, doc.page.width - 140, 86, 10).fill('#EEF2FF');
  doc.fillColor('#1E1B4B').font('Helvetica-Bold').fontSize(12)
    .text('How to check your seat in 10 seconds:', 84, qrY + qrSize + 80, { width: doc.page.width - 168, align: 'center' });
  doc.fillColor('#3730A3').font('Helvetica').fontSize(10.5)
    .text(`1. Scan the QR code above using your phone camera\n2. ${modeHint}\n3. View your Block, Floor, Room Number & exact bench position`, 84, qrY + qrSize + 100, { width: doc.page.width - 168, align: 'center', lineGap: 4 });

  // Blocks footer
  const blocks = [...new Set(data.rooms.filter((r) => r.assignedCount > 0).map((r) => r.blockName))].join(' · ');
  doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(9.5)
    .text(`Blocks Covered: ${blocks || '—'}`, 40, doc.page.height - 80, { width: pageW, align: 'center' });
  doc.font('Helvetica').fontSize(8.5).fillColor('#94A3B8')
    .text('ExamSeatX · VJCET Exam Cell Operations', 40, doc.page.height - 62, { width: pageW, align: 'center' });

  doc.end();
}
