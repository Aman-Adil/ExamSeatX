import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload,
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
} from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import { TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function StudentsImportPage() {
  const [cycles, setCycles] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState('');

  const [data, setData] = useState({ summary: {}, rows: [] });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [preview, setPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/admin/cycles')
      .then(async (list) => {
        setCycles(list);
        if (list[0]) {
          const s = await apiRequest(`/admin/cycles/${list[0].id}/sessions`);
          setSessions(s);
          if (s[0]) setSessionId(s[0].id);
        }
      })
      .catch((e) => setError(e.message));
  }, []);

  async function loadRegistrations(targetId = sessionId, q = search, st = statusFilter) {
    if (!targetId) return;
    const params = new URLSearchParams();
    if (q) params.set('search', q);
    if (st) params.set('status', st);
    const res = await apiRequest(`/admin/sessions/${targetId}/registrations?${params.toString()}`);
    setData(res);
  }

  useEffect(() => {
    if (sessionId) loadRegistrations().catch((e) => setError(e.message));
  }, [sessionId, statusFilter]);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file || !sessionId) return;
    setError('');
    setMessage('');
    setUploading(true);
    try {
      // Client-side SheetJS preview parsing
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

      const previewRes = await apiRequest(`/admin/sessions/${sessionId}/import/preview`, {
        method: 'POST',
        body: { rows },
      });
      setPreview(previewRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleCommit() {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.valid);
    if (validRows.length === 0) {
      setError('No valid rows to import.');
      return;
    }
    setCommitting(true);
    setError('');
    try {
      const res = await apiRequest(`/admin/sessions/${sessionId}/import/commit`, {
        method: 'POST',
        body: { rows: validRows },
      });
      setMessage(`Imported ${res.imported} student(s) (${res.excluded} DETAINED auto-excluded).`);
      setPreview(null);
      await loadRegistrations();
    } catch (err) {
      setError(err.message);
    } finally {
      setCommitting(false);
    }
  }

  function downloadTemplate() {
    const csv = [
      'Register Number,Name,Branch,Semester,Subject Code,Subject Name,Short Name,Status,Special Needs,DOB',
      'VJC23CS901,Sample Student A,CSE,6,CST203,Digital System Design,DSD,REGULAR,NONE,2004-05-12',
      'VJC23EC902,Sample Student B,ECE,6,ECT201,Logic System Design,LSD,ARREAR,MOBILITY,2004-08-22',
      'VJC23ME903,Sample Student C,ME,6,MET205,Engineering Thermodynamics,THERMO,DETAINED,NONE,2004-01-30',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'examseatx_sample_students.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const s = data.summary || {};

  return (
    <AppShell
      title="Student & Subject Ingestion"
      subtitle="Upload CSV/XLSX rosters with SheetJS preview, duplicate detection & auto-exclusion of DETAINED"
      actions={
        <button
          onClick={downloadTemplate}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" /> Template CSV
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-700 font-medium">
          {message}
        </div>
      )}

      {/* Session Picker + Upload Dropzone */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
            Target Exam Session
          </label>
          <select
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            className="w-full text-sm font-medium border border-slate-300 rounded-lg px-3 py-2"
          >
            {sessions.map((sess) => (
              <option key={sess.id} value={sess.id}>
                {sess.name} ({String(sess.exam_date).slice(0, 10)})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2 text-center pt-2">
            <div className="bg-slate-50 rounded-lg p-2">
              <p className="text-base font-bold text-slate-900">{s.eligible ?? 0}</p>
              <p className="text-[10px] text-slate-500 font-medium">Eligible</p>
            </div>
            <div className="bg-amber-50 rounded-lg p-2">
              <p className="text-base font-bold text-amber-700">{s.arrear ?? 0}</p>
              <p className="text-[10px] text-amber-700 font-medium">Arrear</p>
            </div>
            <div className="bg-rose-50 rounded-lg p-2">
              <p className="text-base font-bold text-rose-700">{s.detained ?? 0}</p>
              <p className="text-[10px] text-rose-700 font-medium">Detained</p>
            </div>
          </div>
        </div>

        <label className="lg:col-span-2 bg-white rounded-xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 hover:bg-indigo-50/30 transition p-6 flex flex-col items-center justify-center cursor-pointer text-center">
          <Upload className="h-8 w-8 text-indigo-500 mb-2" />
          <p className="text-sm font-bold text-slate-900">
            {uploading ? 'Parsing spreadsheet...' : 'Upload Student CSV or XLSX File'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Client-side SheetJS preview flags duplicates, missing fields &amp; automatically excludes DETAINED students.
          </p>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileSelect} className="hidden" />
        </label>
      </div>

      {/* Interactive Import Preview */}
      {preview && (
        <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden mb-6">
          <div className="px-5 py-4 bg-indigo-50/70 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-indigo-950">Interactive Import Preview</h2>
              <div className="flex flex-wrap gap-2 mt-1.5 text-xs">
                <TagPill tone="emerald">{preview.summary.valid} Valid</TagPill>
                {preview.summary.errors > 0 && <TagPill tone="rose">{preview.summary.errors} Errors</TagPill>}
                {preview.summary.duplicates > 0 && <TagPill tone="rose">{preview.summary.duplicates} Duplicates</TagPill>}
                {preview.summary.detainedExcluded > 0 && (
                  <TagPill tone="amber">{preview.summary.detainedExcluded} DETAINED (auto-excluded)</TagPill>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setPreview(null)} className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
                Discard
              </button>
              <button
                onClick={handleCommit}
                disabled={committing || preview.summary.valid === 0}
                className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg"
              >
                {committing ? 'Importing...' : `Commit ${preview.summary.valid} Valid Row(s)`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Register No</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Subject</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Needs</th>
                  <th className="px-3 py-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r) => (
                  <tr key={r.rowIndex} className={!r.valid ? 'bg-rose-50/60' : r.willExclude ? 'bg-amber-50/40' : ''}>
                    <td className="px-3 py-2 text-slate-400">{r.rowIndex}</td>
                    <td className="px-3 py-2 font-mono font-semibold">{r.registerNo || '—'}</td>
                    <td className="px-3 py-2">{r.fullName || '—'}</td>
                    <td className="px-3 py-2">{r.subjectCode} <span className="text-slate-400">({r.shortName})</span></td>
                    <td className="px-3 py-2"><TagPill tone={r.examStatus === 'DETAINED' ? 'rose' : r.examStatus === 'ARREAR' ? 'amber' : 'emerald'}>{r.examStatus}</TagPill></td>
                    <td className="px-3 py-2">{r.specialNeeds}</td>
                    <td className="px-3 py-2">
                      {!r.valid ? (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                          <XCircle className="h-3.5 w-3.5 shrink-0" /> {r.issues.join('; ')}
                        </span>
                      ) : r.warnings.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {r.warnings.join('; ')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Existing Registrations Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadRegistrations()}
              placeholder="Search register number or name (press Enter)..."
              className="w-full text-xs border-0 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5"
            >
              <option value="">All Statuses</option>
              <option value="REGULAR">REGULAR</option>
              <option value="ARREAR">ARREAR</option>
              <option value="DETAINED">DETAINED</option>
            </select>
            <TagPill tone="indigo">Mobility: {s.mobility ?? 0}</TagPill>
            <TagPill tone="indigo">Scribe: {s.scribe ?? 0}</TagPill>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Register No</th>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Branch / Sem</th>
                <th className="px-4 py-2.5">Subject</th>
                <th className="px-4 py-2.5">Conflict Group</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Special Needs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.map((r) => (
                <tr key={r.id} className={r.is_excluded ? 'bg-rose-50/30 opacity-75' : ''}>
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{r.register_no}</td>
                  <td className="px-4 py-2.5 text-slate-800">{r.full_name}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.branch} · S{r.semester}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-slate-800">{r.short_name}</span>{' '}
                    <span className="text-slate-400">({r.subject_code})</span>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.group_code ? (
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold text-white"
                        style={{ backgroundColor: r.color_hex || '#4F46E5' }}
                      >
                        {r.group_code}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <TagPill tone={r.exam_status === 'DETAINED' ? 'rose' : r.exam_status === 'ARREAR' ? 'amber' : 'emerald'}>
                      {r.exam_status}{r.is_excluded ? ' (excl.)' : ''}
                    </TagPill>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.special_needs !== 'NONE' ? <TagPill tone="indigo">{r.special_needs}</TagPill> : <span className="text-slate-400">NONE</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
