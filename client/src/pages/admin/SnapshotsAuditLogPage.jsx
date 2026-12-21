import { useEffect, useState } from 'react';
import { Lock, Unlock, Globe, History, Search, CheckCircle2 } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import { StatusBadge, TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function SnapshotsAuditLogPage() {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState('');
  const [snapshots, setSnapshots] = useState([]);
  const [runs, setRuns] = useState([]);
  const [logs, setLogs] = useState({ total: 0, rows: [] });
  const [logSearch, setLogSearch] = useState('');

  const [lockOpen, setLockOpen] = useState(false);
  const [lockForm, setLockForm] = useState({ allocationRunId: '', label: '', lockReason: '' });

  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadSessions() {
    const cycles = await apiRequest('/admin/cycles');
    if (cycles[0]) {
      const s = await apiRequest(`/admin/cycles/${cycles[0].id}/sessions`);
      setSessions(s);
      setSessionId((prev) => prev || s[0]?.id || '');
    }
  }

  async function loadSessionDetails(id) {
    if (!id) return;
    const [snaps, r] = await Promise.all([
      apiRequest(`/admin/sessions/${id}/snapshots`),
      apiRequest(`/admin/sessions/${id}/allocations`),
    ]);
    setSnapshots(snaps);
    setRuns(r);
    if (r[0]) setLockForm((prev) => ({ ...prev, allocationRunId: prev.allocationRunId || r[0].id }));
  }

  async function loadLogs(q = logSearch) {
    const params = new URLSearchParams({ limit: '50' });
    if (q) params.set('search', q);
    setLogs(await apiRequest(`/admin/audit-logs?${params.toString()}`));
  }

  useEffect(() => {
    Promise.all([loadSessions(), loadLogs()]).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (sessionId) loadSessionDetails(sessionId).catch((e) => setError(e.message));
  }, [sessionId]);

  const activeSession = sessions.find((s) => s.id === sessionId);

  async function handleLock(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const snap = await apiRequest(`/admin/sessions/${sessionId}/lock`, {
        method: 'POST',
        body: lockForm,
      });
      setLockOpen(false);
      setLockForm({ ...lockForm, label: '', lockReason: '' });
      setMessage(`Session locked with immutable Snapshot v${snap.version_number}.`);
      await Promise.all([loadSessions(), loadSessionDetails(sessionId), loadLogs()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/admin/sessions/${sessionId}/publish`, { method: 'POST' });
      setMessage(`Published Snapshot v${res.versionNumber}! Public Student QR Lookup is now LIVE.`);
      await Promise.all([loadSessions(), loadSessionDetails(sessionId), loadLogs()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlock(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/admin/sessions/${sessionId}/unlock`, {
        method: 'POST',
        body: { reasonNote: unlockReason },
      });
      setUnlockOpen(false);
      setUnlockReason('');
      setMessage('Session unlocked and recorded in the audit log.');
      await Promise.all([loadSessions(), loadSessionDetails(sessionId), loadLogs()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Lock, Publish & Audit Logs"
      subtitle="Versioned immutable snapshots with mandatory reason-tracked unlocking"
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-medium flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {message}
        </div>
      )}

      {/* Session Workflow Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-4">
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

        <div className="flex flex-wrap items-center gap-2">
          {activeSession && !['LOCKED', 'PUBLISHED'].includes(activeSession.status) && (
            <button
              onClick={() => setLockOpen(true)}
              disabled={busy || runs.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" /> Lock &amp; Snapshot
            </button>
          )}
          {activeSession?.status === 'LOCKED' && (
            <button
              onClick={handlePublish}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Globe className="h-3.5 w-3.5" /> Publish to Students
            </button>
          )}
          {activeSession && ['LOCKED', 'PUBLISHED'].includes(activeSession.status) && (
            <button
              onClick={() => setUnlockOpen(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
            >
              <Unlock className="h-3.5 w-3.5" /> Unlock (Reason Required)
            </button>
          )}
        </div>
      </div>

      {/* Snapshots Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
          <Lock className="h-3.5 w-3.5 text-indigo-600" />
          Versioned Snapshots ({snapshots.length})
        </div>
        {snapshots.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">No snapshots locked for this session yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Label &amp; Reason</th>
                  <th className="px-4 py-2.5">Metrics</th>
                  <th className="px-4 py-2.5">Locked By</th>
                  <th className="px-4 py-2.5 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshots.map((snap) => (
                  <tr key={snap.id}>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono font-bold text-indigo-700">v{snap.version_number}</span>{' '}
                      {snap.is_active && <TagPill tone="emerald">Active</TagPill>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{snap.label}</div>
                      <div className="text-[11px] text-slate-500">{snap.lock_reason}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {snap.assigned_candidates} seats · {snap.hard_violations} hard viol. · Soft {snap.soft_score}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{snap.locked_by_name || 'Admin'}</td>
                    <td className="px-4 py-3 text-right text-slate-500 whitespace-nowrap">
                      {new Date(snap.locked_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Log Timeline */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
            <History className="h-3.5 w-3.5 text-indigo-600" />
            Append-Only Audit Log ({logs.total})
          </div>
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadLogs()}
              placeholder="Filter action or reason..."
              className="text-xs border-0 focus:outline-none w-48"
            />
          </div>
        </div>
        <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
          {logs.rows.map((log) => (
            <div key={log.id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-2 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <TagPill tone={log.action.includes('UNLOCK') ? 'rose' : log.action.includes('PUBLISH') ? 'emerald' : 'indigo'}>
                    {log.action}
                  </TagPill>
                  <span className="font-semibold text-slate-800">{log.actor_name || 'System'}</span>
                  <span className="text-slate-400">({log.entity_type})</span>
                </div>
                {log.reason_note && (
                  <p className="text-slate-600 mt-1 italic">“{log.reason_note}”</p>
                )}
              </div>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">
                {new Date(log.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Lock Modal */}
      <Modal open={lockOpen} onClose={() => setLockOpen(false)} title="Lock & Create Immutable Snapshot" maxWidth="max-w-md">
        <form onSubmit={handleLock} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Allocation Run to Freeze</label>
            <select
              value={lockForm.allocationRunId}
              onChange={(e) => setLockForm({ ...lockForm, allocationRunId: e.target.value })}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.is_disruption_run ? '[DISRUPTION] ' : ''}{r.adjacency_mode} · {r.assigned_candidates} seats · {new Date(r.created_at).toLocaleString()}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Snapshot Label</label>
            <input
              value={lockForm.label}
              onChange={(e) => setLockForm({ ...lockForm, label: e.target.value })}
              placeholder="e.g., Final Pre-Exam Seating Plan"
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Lock Note</label>
            <input
              value={lockForm.lockReason}
              onChange={(e) => setLockForm({ ...lockForm, lockReason: e.target.value })}
              placeholder="Verified zero conflicts, ready for exam cell approval"
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLockOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-bold bg-amber-600 text-white rounded-lg">Freeze Snapshot</button>
          </div>
        </form>
      </Modal>

      {/* Unlock Modal */}
      <Modal
        open={unlockOpen}
        onClose={() => setUnlockOpen(false)}
        title="Unlock Session"
        subtitle="Unlocking disables public QR lookup until re-published. Previous snapshots remain immutable."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleUnlock} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mandatory Reason Note (min 5 characters)
            </label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              placeholder="e.g., Added late arrear candidate approved by Exam Controller..."
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUnlockOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-bold bg-rose-600 text-white rounded-lg">Confirm Unlock</button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
