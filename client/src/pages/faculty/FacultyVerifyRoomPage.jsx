import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCheck,
  Save,
  Send,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import RoomGridEditor, { generateDefaultSeats } from '../../components/grid/RoomGridEditor';
import Countdown from '../../components/common/Countdown';
import { StatusBadge } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function FacultyVerifyRoomPage() {
  const { assignmentId } = useParams();
  const navigate = useNavigate();

  const [assignment, setAssignment] = useState(null);
  const [checklist, setChecklist] = useState([]);
  const [responses, setResponses] = useState({}); // itemId -> { valueBool, valueText }

  const [numColumns, setNumColumns] = useState(3);
  const [rowsPerCol, setRowsPerCol] = useState(5);
  const [colRowCounts, setColRowCounts] = useState(null);
  const [benchCapacity, setBenchCapacity] = useState(2);
  const [seats, setSeats] = useState([]);
  const [gridModified, setGridModified] = useState(false);

  const [confirmedNoChanges, setConfirmedNoChanges] = useState(false);
  const [hasCriticalIssue, setHasCriticalIssue] = useState(false);
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest(`/faculty/assignments/${assignmentId}`)
      .then((data) => {
        setAssignment(data.assignment);
        setChecklist(data.checklistItems || []);

        const bp = data.blueprint;
        if (bp) {
          setNumColumns(bp.num_columns);
          setRowsPerCol(bp.rows_per_col);
          setColRowCounts(bp.col_row_counts || null);
          setBenchCapacity(bp.bench_capacity);
          setSeats(data.seats || generateDefaultSeats(bp.num_columns, bp.rows_per_col, bp.bench_capacity, [], bp.col_row_counts));
        } else {
          setSeats(generateDefaultSeats(3, 5, 2));
        }

        const respMap = {};
        for (const item of data.checklistItems || []) {
          respMap[item.id] = {
            valueBool: item.value_bool ?? null,
            valueText: item.value_text ?? '',
          };
        }
        setResponses(respMap);
        setConfirmedNoChanges(Boolean(data.assignment.confirmed_no_changes));
        setHasCriticalIssue(Boolean(data.assignment.has_critical_issue));
        setNotes(data.assignment.notes || '');
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [assignmentId]);

  function buildPayload(noChangesOverride = confirmedNoChanges) {
    return {
      confirmedNoChanges: noChangesOverride,
      hasCriticalIssue,
      notes: notes || null,
      responses: checklist.map((item) => ({
        checklistItemId: item.id,
        valueBool: item.input_type === 'BOOLEAN' ? (responses[item.id]?.valueBool ?? null) : null,
        valueText: item.input_type === 'TEXT' ? (responses[item.id]?.valueText ?? '') : null,
      })),
      blueprint: noChangesOverride
        ? null
        : {
            numColumns,
            rowsPerCol,
            colRowCounts,
            benchCapacity,
            seats: seats.map((s) => ({
              colIndex: s.colIndex,
              rowIndex: s.rowIndex,
              seatPos: s.seatPos,
              status: s.status,
            })),
            changeNote: gridModified ? 'Updated by faculty auditor' : 'Verified layout',
          },
    };
  }

  async function handleSaveDraft() {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await apiRequest(`/faculty/assignments/${assignmentId}/draft`, {
        method: 'PUT',
        body: buildPayload(confirmedNoChanges),
      });
      setMessage('Draft saved.');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(noChangesMode = confirmedNoChanges) {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await apiRequest(`/faculty/assignments/${assignmentId}/submit`, {
        method: 'POST',
        body: buildPayload(noChangesMode),
      });
      navigate('/faculty', { replace: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  function setBool(itemId, value) {
    setResponses((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], valueBool: value },
    }));
  }

  function setText(itemId, value) {
    setResponses((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], valueText: value },
    }));
  }

  function handleConfirmNoChangesToggle() {
    const next = !confirmedNoChanges;
    setConfirmedNoChanges(next);
    if (next) {
      setGridModified(false);
    }
  }

  if (loading) {
    return (
      <AppShell title="Room Verification">
        <div className="py-12 text-center text-sm text-slate-500">Loading room blueprint...</div>
      </AppShell>
    );
  }

  if (!assignment) {
    return (
      <AppShell title="Room Verification">
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700">
          {error || 'Assignment not found.'}
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={`Verify ${assignment.room_number}`}
      subtitle={`${assignment.block_name} · Floor ${assignment.floor === 0 ? 'Ground' : assignment.floor}`}
      actions={
        <Link
          to="/faculty"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </Link>
      }
    >
      <div className="space-y-5 pb-24">
        {/* Status bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={assignment.effective_status} />
            <span className="text-xs text-slate-500">{assignment.cycle_name}</span>
          </div>
          <Countdown deadlineAt={assignment.deadline_at} status={assignment.status} />
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-700 font-medium">
            {message}
          </div>
        )}

        {/* Reusable Blueprint Shortcut */}
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-emerald-950">Same as last exam?</p>
            <p className="text-xs text-emerald-800/80">Tap to keep the saved bench layout.</p>
          </div>
          <button
            type="button"
            onClick={handleConfirmNoChangesToggle}
            className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition ${
              confirmedNoChanges
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-100'
            }`}
          >
            <CheckCheck className="h-4 w-4" />
            {confirmedNoChanges ? 'No Changes' : 'Confirm No Changes'}
          </button>
        </div>

        {/* Visual Room Grid Builder */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Visual Seating Grid
            </h2>
            {confirmedNoChanges && (
              <span className="text-[11px] font-medium text-emerald-700">
                Locked to previous blueprint (click button above to edit)
              </span>
            )}
          </div>
          <RoomGridEditor
            numColumns={numColumns}
            rowsPerCol={rowsPerCol}
            colRowCounts={colRowCounts}
            benchCapacity={benchCapacity}
            seats={seats}
            readOnly={confirmedNoChanges}
            onChangeLayout={(dims) => {
              setNumColumns(dims.numColumns);
              setRowsPerCol(dims.rowsPerCol);
              setColRowCounts(dims.colRowCounts || null);
              setBenchCapacity(dims.benchCapacity);
              setGridModified(true);
            }}
            onChangeSeats={(next) => {
              setSeats(next);
              setGridModified(true);
            }}
          />
        </section>

        {/* Dynamic Audit Checklist */}
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            2. Dynamic Room Condition Checklist
          </h2>
          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            {checklist.map((item) => {
              const val = responses[item.id] || {};
              return (
                <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {item.label}
                      {item.is_required && <span className="text-rose-500 ml-1">*</span>}
                    </p>
                    <p className="text-[11px] text-slate-400 uppercase tracking-wide mt-0.5">
                      {item.category}
                    </p>
                  </div>

                  {item.input_type === 'BOOLEAN' ? (
                    <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => setBool(item.id, true)}
                        className={`inline-flex items-center gap-1 px-4 py-2 text-xs font-bold transition ${
                          val.valueBool === true
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setBool(item.id, false)}
                        className={`inline-flex items-center gap-1 px-4 py-2 text-xs font-bold border-l border-slate-200 transition ${
                          val.valueBool === false
                            ? 'bg-rose-600 text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" /> No
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={val.valueText || ''}
                      onChange={(e) => setText(item.id, e.target.value)}
                      placeholder="Enter remarks..."
                      className="sm:w-64 text-sm border border-slate-300 rounded-lg px-3 py-2"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Notes & Issue Flag */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            3. Notes &amp; Issue Flag
          </h2>
          <label className="flex items-center gap-2.5 text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={hasCriticalIssue}
              onChange={(e) => setHasCriticalIssue(e.target.checked)}
              className="h-4 w-4 accent-rose-600"
            />
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Flag Critical Issue for Exam Cell Attention
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Any remarks (e.g., Row 3 fan making noise, needs electrician before Monday)..."
            className="w-full text-sm border border-slate-300 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </section>
      </div>

      {/* Sticky mobile action bar */}
      <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 p-3 z-20">
        <div className="max-w-4xl mx-auto flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveDraft}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(confirmedNoChanges)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {saving ? 'Submitting...' : assignment.status === 'SUBMITTED' ? 'Update Verification' : 'Submit Verification'}
          </button>
        </div>
      </div>
    </AppShell>
  );
}
