import { useEffect, useState } from 'react';
import {
  UserPlus,
  Eye,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import Countdown from '../../components/common/Countdown';
import CopyReminderButton from '../../components/common/CopyReminderButton';
import RoomGridEditor from '../../components/grid/RoomGridEditor';
import { StatusBadge, TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function AuditTrackerPage() {
  const [cycles, setCycles] = useState([]);
  const [cycleId, setCycleId] = useState('');
  const [tracker, setTracker] = useState(null);
  const [groupBy, setGroupBy] = useState('block'); // block | dept
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [rooms, setRooms] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [error, setError] = useState('');

  const [assignModal, setAssignModal] = useState(false);
  const [assignForm, setAssignForm] = useState({
    roomId: '',
    facultyId: '',
    deadlineAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 16),
  });

  const [inspectData, setInspectData] = useState(null);

  async function loadTracker(targetCycleId) {
    if (!targetCycleId) return;
    const data = await apiRequest(`/admin/cycles/${targetCycleId}/tracker`);
    setTracker(data);
  }

  useEffect(() => {
    Promise.all([
      apiRequest('/admin/cycles'),
      apiRequest('/admin/rooms'),
      apiRequest('/admin/faculty'),
    ])
      .then(([c, r, f]) => {
        setCycles(c);
        setRooms(r);
        setFaculty(f);
        if (r[0]) setAssignForm((p) => ({ ...p, roomId: r[0].id }));
        if (f[0]) setAssignForm((p) => ({ ...p, facultyId: f[0].id }));
        if (c[0]) {
          setCycleId(c[0].id);
          return loadTracker(c[0].id);
        }
        return undefined;
      })
      .catch((e) => setError(e.message));
  }, []);

  async function handleAssign(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/admin/cycles/${cycleId}/assignments`, {
        method: 'POST',
        body: {
          assignments: [
            {
              roomId: assignForm.roomId,
              facultyId: assignForm.facultyId,
              deadlineAt: new Date(assignForm.deadlineAt).toISOString(),
            },
          ],
        },
      });
      setAssignModal(false);
      await loadTracker(cycleId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function openInspect(assignmentId) {
    setError('');
    try {
      setInspectData(await apiRequest(`/admin/assignments/${assignmentId}/audit`));
    } catch (err) {
      setError(err.message);
    }
  }

  const groups = groupBy === 'block' ? tracker?.byBlock || [] : tracker?.byDepartment || [];
  const summary = tracker?.summary || { total: 0, SUBMITTED: 0, IN_PROGRESS: 0, PENDING: 0, OVERDUE: 0 };

  return (
    <AppShell
      title="Live Audit Submission Tracker"
      subtitle="Grouped by Block or Department with one-click copyable reminder text"
      actions={
        <button
          onClick={() => setAssignModal(true)}
          disabled={!cycleId}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold px-3 py-2 rounded-lg"
        >
          <UserPlus className="h-3.5 w-3.5" /> Assign Room
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={cycleId}
            onChange={(e) => {
              setCycleId(e.target.value);
              loadTracker(e.target.value).catch((err) => setError(err.message));
            }}
            className="text-xs font-semibold bg-white border border-slate-300 rounded-lg px-3 py-2"
          >
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <div className="inline-flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
            <button
              onClick={() => setGroupBy('block')}
              className={`px-3 py-1.5 rounded-md font-semibold ${groupBy === 'block' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}
            >
              By Block
            </button>
            <button
              onClick={() => setGroupBy('dept')}
              className={`px-3 py-1.5 rounded-md font-semibold ${groupBy === 'dept' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}
            >
              By Department
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            ['ALL', `All (${summary.total})`],
            ['SUBMITTED', `Submitted (${summary.SUBMITTED})`],
            ['IN_PROGRESS', `In Progress (${summary.IN_PROGRESS})`],
            ['PENDING', `Pending (${summary.PENDING})`],
            ['OVERDUE', `Overdue (${summary.OVERDUE})`],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilterStatus(key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                filterStatus === key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Cards */}
      <div className="space-y-5">
        {groups.map((grp) => {
          const visibleRooms =
            filterStatus === 'ALL'
              ? grp.rooms
              : grp.rooms.filter((r) => r.effective_status === filterStatus);
          if (visibleRooms.length === 0) return null;

          const grpPct = grp.total > 0 ? Math.round((grp.SUBMITTED / grp.total) * 100) : 0;

          return (
            <div key={grp.key} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {grp.name} <span className="text-xs font-normal text-slate-500">({grp.key})</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {grp.SUBMITTED}/{grp.total} submitted ({grpPct}%)
                    {grp.OVERDUE > 0 && <span className="text-rose-600 font-semibold"> · {grp.OVERDUE} overdue</span>}
                  </p>
                </div>
                <div className="w-32 h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${grpPct}%` }} />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {visibleRooms.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                          {item.room_number}
                          <div className="text-[11px] font-normal text-slate-500">
                            {item.usable_seats} usable · v{item.version_number}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">{item.faculty_name}</div>
                          <div className="text-[11px] text-slate-500">{item.faculty_email}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={item.effective_status} />
                            {item.confirmed_no_changes && (
                              <TagPill tone="slate">No Changes</TagPill>
                            )}
                            {item.has_critical_issue && (
                              <TagPill tone="rose"><AlertTriangle className="h-3 w-3" /> Issue</TagPill>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Countdown deadlineAt={item.deadline_at} status={item.status} />
                          {item.last_reminded_at && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Clock className="h-2.5 w-2.5" />
                              Reminded {new Date(item.last_reminded_at).toLocaleDateString()}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          {item.effective_status !== 'SUBMITTED' && (
                            <CopyReminderButton
                              assignmentId={item.id}
                              onCopied={() => loadTracker(cycleId)}
                            />
                          )}
                          <button
                            onClick={() => openInspect(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-3 w-3" /> Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Assign Room Modal */}
      <Modal open={assignModal} onClose={() => setAssignModal(false)} title="Assign Room to Faculty Auditor" maxWidth="max-w-md">
        <form onSubmit={handleAssign} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Room</label>
            <select value={assignForm.roomId} onChange={(e) => setAssignForm({ ...assignForm, roomId: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>{r.room_number} ({r.block_name})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Faculty Auditor</label>
            <select value={assignForm.facultyId} onChange={(e) => setAssignForm({ ...assignForm, facultyId: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
              {faculty.map((f) => (
                <option key={f.id} value={f.id}>{f.full_name} ({f.department_code || '—'})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Hard Submission Deadline</label>
            <input type="datetime-local" required value={assignForm.deadlineAt} onChange={(e) => setAssignForm({ ...assignForm, deadlineAt: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignModal(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">Save Assignment</button>
          </div>
        </form>
      </Modal>

      {/* Inspect Audit Modal */}
      <Modal
        open={Boolean(inspectData)}
        onClose={() => setInspectData(null)}
        title={`Audit Inspection — ${inspectData?.assignment?.room_number || ''}`}
        subtitle={`Auditor: ${inspectData?.assignment?.faculty_name || ''} · ${inspectData?.assignment?.block_name || ''}`}
        maxWidth="max-w-4xl"
      >
        {inspectData && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={inspectData.assignment.effective_status} />
              {inspectData.assignment.confirmed_no_changes && (
                <TagPill tone="indigo">Confirmed No Changes from Previous Cycle</TagPill>
              )}
              {inspectData.assignment.has_critical_issue && (
                <TagPill tone="rose"><AlertTriangle className="h-3 w-3" /> Critical Issue Flagged</TagPill>
              )}
            </div>

            {inspectData.blueprint && (
              <RoomGridEditor
                numColumns={inspectData.blueprint.num_columns}
                rowsPerCol={inspectData.blueprint.rows_per_col}
                colRowCounts={inspectData.blueprint.col_row_counts}
                benchCapacity={inspectData.blueprint.bench_capacity}
                seats={inspectData.seats}
                readOnly
              />
            )}

            {inspectData.responses?.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Checklist Responses
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inspectData.responses.map((r) => (
                    <div key={r.checklist_item_id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                      <span className="text-slate-700 font-medium">{r.label}</span>
                      {r.input_type === 'BOOLEAN' ? (
                        r.value_bool === true ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="h-3.5 w-3.5" /> Yes</span>
                        ) : r.value_bool === false ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-semibold"><XCircle className="h-3.5 w-3.5" /> No</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )
                      ) : (
                        <span className="text-slate-600">{r.value_text || '—'}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {inspectData.assignment.notes && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700">
                <strong className="text-slate-900">Faculty Notes:</strong> {inspectData.assignment.notes}
              </div>
            )}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
