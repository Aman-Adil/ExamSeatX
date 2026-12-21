import { useEffect, useState } from 'react';
import {
  FileDown,
  LayoutGrid,
  ClipboardList,
  Package,
  QrCode,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import { StatusBadge } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

const EXPORT_CARDS = [
  {
    key: 'hall-door-sheet.pdf',
    title: 'Hall Door Sheet',
    desc: 'A4 Landscape visual bench grid per room with register numbers and color-coded Conflict Groups.',
    icon: LayoutGrid,
    tone: 'text-indigo-600 bg-indigo-50',
  },
  {
    key: 'attendance-sheet.pdf',
    title: 'Invigilator Attendance Sheet',
    desc: 'Ordered candidate list per room with blank Answer Booklet Barcode and Signature columns.',
    icon: ClipboardList,
    tone: 'text-emerald-600 bg-emerald-50',
  },
  {
    key: 'paper-bundles.pdf',
    title: 'Question Paper Bundle Summary',
    desc: 'Exact subject paper counts required per room, grouped Conflict Group totals, and grand dispatch summary.',
    icon: Package,
    tone: 'text-amber-600 bg-amber-50',
  },
  {
    key: 'qr-poster.pdf',
    title: 'Notice Board QR Poster',
    desc: 'Print-ready poster with session details and dynamic QR code linking to the Student Lookup page.',
    icon: QrCode,
    tone: 'text-rose-600 bg-rose-50',
  },
];

export default function ExportsPage() {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState('');
  const [qrPreview, setQrPreview] = useState(null);
  const [downloading, setDownloading] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/admin/cycles')
      .then(async (cycles) => {
        if (cycles[0]) {
          const sess = await apiRequest(`/admin/cycles/${cycles[0].id}/sessions`);
          setSessions(sess);
          if (sess[0]) setSessionId(sess[0].id);
        }
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    apiRequest(`/admin/sessions/${sessionId}/exports/qr-preview`)
      .then(setQrPreview)
      .catch((e) => setError(e.message));
  }, [sessionId]);

  async function downloadPdf(endpoint) {
    setError('');
    setDownloading(endpoint);
    try {
      const blob = await apiRequest(`/admin/sessions/${sessionId}/exports/${endpoint}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = endpoint;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloading('');
    }
  }

  async function copyLink() {
    if (!qrPreview?.lookupUrl) return;
    await navigator.clipboard?.writeText(qrPreview.lookupUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const activeSession = sessions.find((s) => s.id === sessionId);

  return (
    <AppShell
      title="Print & Publish"
      subtitle="Download PDF sheets and publish QR lookup"
      actions={
        <Link to="/office/snapshots" className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
          Lock / Publish &amp; Logs
        </Link>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            className="text-sm font-semibold border border-slate-300 rounded-lg px-3 py-2"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({String(s.exam_date).slice(0, 10)})
              </option>
            ))}
          </select>
          {activeSession && <StatusBadge status={activeSession.status} />}
        </div>
        <span className="text-xs text-slate-500">
          Exports pull from the active immutable snapshot (or latest draft run).
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {EXPORT_CARDS.map(({ key, title, desc, icon: Icon, tone }) => (
            <div key={key} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center mb-3 ${tone}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">{title}</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{desc}</p>
              </div>
              <button
                onClick={() => downloadPdf(key)}
                disabled={!sessionId || downloading === key}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-indigo-600 text-white transition disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5" />
                {downloading === key ? 'Generating PDF...' : 'Download PDF'}
              </button>
            </div>
          ))}
        </div>

        {/* Live QR Code Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm text-center flex flex-col items-center justify-center">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Student Exam-Day QR Link
          </p>
          {qrPreview?.qrDataUrl ? (
            <img
              src={qrPreview.qrDataUrl}
              alt="Student Lookup QR Code"
              className="w-44 h-44 rounded-xl border border-slate-200 p-2 bg-white shadow-sm"
            />
          ) : (
            <div className="w-44 h-44 rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-400">
              Loading QR...
            </div>
          )}
          <p className="text-[11px] font-mono text-slate-500 break-all mt-3">
            {qrPreview?.lookupUrl}
          </p>
          <div className="flex items-center gap-2 mt-4 w-full">
            <button
              onClick={copyLink}
              className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
            <a
              href={sessionId ? `/lookup/${sessionId}` : '/lookup'}
              target="_blank"
              rel="noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold py-2 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Page
            </a>
          </div>
          {activeSession?.status !== 'PUBLISHED' && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
              Publish this session in <strong>Snapshots &amp; Logs</strong> to activate public student lookup.
            </p>
          )}
        </div>
      </div>
    </AppShell>
  );
}
