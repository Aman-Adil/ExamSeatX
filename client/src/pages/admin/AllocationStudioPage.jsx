import { useEffect, useState } from 'react';
import {
  Play,
  ShieldCheck,
  AlertTriangle,
  Zap,
  CheckCircle2,
  Monitor,
  Accessibility,
  Video,
  Wrench,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Link } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import { StatusBadge, TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function AllocationStudioPage() {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState('');
  const [runs, setRuns] = useState([]);
  const [activeDetail, setActiveDetail] = useState(null);
  const [selectedRoomId, setSelectedRoomId] = useState('');

  const [config, setConfig] = useState({
    seatingStyle: 'KTU_COLUMN_ORDER',
    adjacencyMode: 'HORIZONTAL_ONLY',
    treatAisleAsAdjacent: false,
    bufferSpacing: false,
    prioritizeCctv: true,
    includeOverflow: false,
    seedKey: 'vjcet-ktu-1',
  });

  const [feasibility, setFeasibility] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Disruption modal
  const [disruptOpen, setDisruptOpen] = useState(false);
  const [disruptForm, setDisruptForm] = useState({
    disruptionType: 'ROOM_OUT_OF_ORDER',
    targetRoomId: '',
    affectedSeatIds: [],
    reason: 'Water leakage / power outage reported on exam morning',
  });
  const [disruptResult, setDisruptResult] = useState(null);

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

  async function loadRuns(targetSessionId = sessionId, selectRunId = null) {
    if (!targetSessionId) return;
    const list = await apiRequest(`/admin/sessions/${targetSessionId}/allocations`);
    setRuns(list);
    const id = selectRunId || list[0]?.id;
    if (id) {
      const detail = await apiRequest(`/admin/allocations/${id}`);
      setActiveDetail(detail);
      setSelectedRoomId((prev) =>
        detail.rooms.some((r) => r.id === prev) ? prev : detail.rooms[0]?.id || ''
      );
      if (detail.rooms[0]) {
        setDisruptForm((p) => ({ ...p, targetRoomId: p.targetRoomId || detail.rooms[0].id }));
      }
    } else {
      setActiveDetail(null);
    }
  }

  useEffect(() => {
    if (sessionId) {
      setFeasibility(null);
      setDisruptResult(null);
      loadRuns(sessionId).catch((e) => setError(e.message));
    }
  }, [sessionId]);

  async function handleFeasibility() {
    setBusy(true);
    setError('');
    setBanner('');
    try {
      const res = await apiRequest(`/admin/sessions/${sessionId}/allocation/feasibility`, {
        method: 'POST',
        body: config,
      });
      setFeasibility(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRunSolver() {
    setBusy(true);
    setError('');
    setBanner('');
    setDisruptResult(null);
    try {
      const res = await apiRequest(`/admin/sessions/${sessionId}/allocation/run`, {
        method: 'POST',
        body: config,
      });
      setBanner(
        `Allocated ${res.scorecard.assignedCandidates}/${res.scorecard.totalCandidates} students · ${res.scorecard.hardViolations} hard violations · Soft score ${res.scorecard.softScore}/100.`
      );
      await loadRuns(sessionId, res.run.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDisruption(e) {
    e.preventDefault();
    if (!activeDetail?.run?.id) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest(`/admin/sessions/${sessionId}/allocation/disruption`, {
        method: 'POST',
        body: {
          sourceRunId: activeDetail.run.id,
          disruptionType: disruptForm.disruptionType,
          targetRoomId: disruptForm.targetRoomId,
          affectedSeatIds: disruptForm.disruptionType === 'SEATS_BROKEN' ? disruptForm.affectedSeatIds : [],
          reason: disruptForm.reason,
        },
      });
      setDisruptResult(res);
      setDisruptOpen(false);
      setBanner(
        `Disruption handled: ${res.pinnedCount} seats kept pinned, ${res.moves.length} student(s) moved to free seats without scrambling unaffected rooms.`
      );
      await loadRuns(sessionId, res.run.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sc = activeDetail?.scorecard;
  const activeRoom = activeDetail?.rooms?.find((r) => r.id === selectedRoomId);
  const disruptRoomObj = activeDetail?.rooms?.find((r) => r.id === disruptForm.targetRoomId);
  const chartData = (sc?.roomBreakdown || []).map((r) => ({
    name: r.roomNumber,
    utilization: r.utilizationPct,
    assigned: r.assigned,
    capacity: r.usableSeats,
  }));

  return (
    <AppShell
      title="Seating"
      subtitle="2-seater · same class behind by reg no"
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Link to="/office/students" className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50">
            Students
          </Link>
          <Link to="/office/conflicts" className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50">
            Conflicts
          </Link>
          {activeDetail && (
            <button
              onClick={() => setDisruptOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
            >
              <Wrench className="h-3.5 w-3.5" /> Fix Broken
            </button>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
      {banner && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-medium flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {banner}
        </div>
      )}

      {/* Config Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm mb-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Exam Session
            </label>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="w-full text-sm font-medium border border-slate-300 rounded-lg px-3 py-2"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({String(s.exam_date).slice(0, 10)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Seating Pattern
            </label>
            <select
              value={config.seatingStyle}
              onChange={(e) => setConfig({ ...config, seatingStyle: e.target.value })}
              className="w-full text-sm font-medium border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="KTU_COLUMN_ORDER">2-Seater Column Order (Same class behind by Reg No)</option>
              <option value="CONSTRAINT_OPTIMIZED">Advanced Conflict Solver (Mixed)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Conflict Separation Rule
            </label>
            <select
              value={config.adjacencyMode}
              onChange={(e) => setConfig({ ...config, adjacencyMode: e.target.value })}
              className="w-full text-sm font-medium border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="HORIZONTAL_ONLY">Opposite Bench End (Default)</option>
              <option value="CROSS">Cross (Horizontal + Front-Back)</option>
              <option value="EIGHT_NEIGHBOR">8-Neighbor (incl. Diagonal)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={config.treatAisleAsAdjacent} onChange={(e) => setConfig({ ...config, treatAisleAsAdjacent: e.target.checked })} className="accent-indigo-600" />
              Aisle seats adjacent
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={config.bufferSpacing} onChange={(e) => setConfig({ ...config, bufferSpacing: e.target.checked })} className="accent-indigo-600" />
              Prefer buffer spacing
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={config.prioritizeCctv} onChange={(e) => setConfig({ ...config, prioritizeCctv: e.target.checked })} className="accent-emerald-600" />
              Prioritize CCTV rooms
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={config.includeOverflow} onChange={(e) => setConfig({ ...config, includeOverflow: e.target.checked })} className="accent-amber-600" />
              Include overflow rooms
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleFeasibility}
              disabled={busy || !sessionId}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" /> Check Feasibility
            </button>
            <button
              onClick={handleRunSolver}
              disabled={busy || !sessionId}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> {busy ? 'Running...' : 'Run Allocation Engine'}
            </button>
          </div>
        </div>
      </div>

      {/* Pre-allocation Feasibility Check */}
      {feasibility && (
        <div
          className={`rounded-2xl border p-5 mb-6 ${
            feasibility.feasible
              ? 'bg-emerald-50/60 border-emerald-200'
              : 'bg-rose-50/70 border-rose-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              {feasibility.feasible ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-rose-600" />
              )}
              {feasibility.feasible ? 'Feasibility Check Passed' : 'Feasibility Issues Detected'}
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <TagPill tone="slate">{feasibility.stats.eligibleCandidates} eligible ({feasibility.stats.excludedCandidates} excl.)</TagPill>
              <TagPill tone="emerald">{feasibility.stats.usableSeats} usable seats</TagPill>
              <TagPill tone="indigo">Max/Group: {feasibility.stats.groupUpperBound}</TagPill>
              <TagPill tone="indigo">Accessible front: {feasibility.stats.accessibleFrontSeats}</TagPill>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            {feasibility.groups.map((g) => (
              <span
                key={g.groupKey}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: g.colorHex }}
              >
                {g.label}: {g.count}
              </span>
            ))}
          </div>

          {feasibility.warnings.length > 0 && (
            <ul className="space-y-1 text-xs text-slate-800 mb-2">
              {feasibility.warnings.map((w, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span><strong>{w.severity}:</strong> {w.message}</span>
                </li>
              ))}
            </ul>
          )}
          {feasibility.remedies.length > 0 && (
            <div className="text-xs text-indigo-800 bg-white/80 rounded-lg p-2.5 border border-indigo-100">
              <strong>Recommended Fixes:</strong> {feasibility.remedies.join(' • ')}
            </div>
          )}
        </div>
      )}

      {/* Disruption Diff Summary */}
      {disruptResult && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-6">
          <p className="text-xs font-bold text-amber-900 mb-2">
            <Zap className="h-3.5 w-3.5 inline mr-1" />
            Disruption Move Diff ({disruptResult.moves.length} moved · {disruptResult.pinnedCount} pinned untouched)
          </p>
          <div className="flex flex-wrap gap-2">
            {disruptResult.moves.map((m) => (
              <span key={m.registrationId} className="text-[11px] font-mono bg-white border border-amber-200 rounded-md px-2 py-1 text-amber-900">
                <strong>{m.registerNo}</strong> → {m.toRoomNumber} ({m.toSeatLabel})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Run History + Active Scorecard */}
      {activeDetail && sc && (
        <div className="space-y-6">
          {/* Run switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Viewing Run:</span>
              <select
                value={activeDetail.run.id}
                onChange={(e) => loadRuns(sessionId, e.target.value)}
                className="text-xs font-semibold bg-white border border-slate-300 rounded-lg px-3 py-1.5"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.is_disruption_run ? '[DISRUPTION] ' : ''}{r.adjacency_mode} · {r.assigned_candidates}/{r.total_candidates} · {new Date(r.created_at).toLocaleString()}
                  </option>
                ))}
              </select>
              <StatusBadge status={activeDetail.run.status} />
            </div>
          </div>

          {/* Scorecard KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Utilization', value: `${sc.utilizationPct}%`, sub: `${sc.assignedCandidates}/${sc.usableSeats} seats`, tone: 'text-indigo-700' },
              { label: 'Hard Violations', value: sc.hardViolations, sub: 'Target: 0', tone: sc.hardViolations === 0 ? 'text-emerald-700' : 'text-rose-700' },
              { label: 'Soft Score', value: `${sc.softScore}`, sub: 'Out of 100', tone: 'text-slate-900' },
              { label: 'Diagonal Conflicts', value: sc.diagonalConflicts, sub: `Front-Back: ${sc.frontBackConflicts}`, tone: 'text-amber-700' },
              { label: 'CCTV Coverage', value: `${sc.cctvCoveragePct}%`, sub: 'Assigned seats', tone: 'text-emerald-700' },
              { label: 'Accessibility', value: `${sc.accessibilityPct}%`, sub: `${sc.specialCompliant}/${sc.specialTotal} compliant`, tone: 'text-indigo-700' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
                <p className="text-[11px] font-medium text-slate-500">{kpi.label}</p>
                <p className={`text-xl font-bold mt-0.5 ${kpi.tone}`}>{kpi.value}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* Recharts Utilization Chart */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
              Room Utilization (%)
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} unit="%" />
                  <Tooltip
                    formatter={(value, _name, props) => [
                      `${value}% (${props.payload.assigned}/${props.payload.capacity} seats)`,
                      'Utilization',
                    ]}
                  />
                  <Bar dataKey="utilization" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Visual Hall Layout Preview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Color-Coded Hall Layout Preview</h3>
                <p className="text-xs text-slate-500">Select a room to inspect bench assignments and paper bundle counts.</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeDetail.rooms.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setSelectedRoomId(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      r.id === selectedRoomId
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {r.roomNumber} ({r.assignedCount})
                  </button>
                ))}
              </div>
            </div>

            {activeRoom && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <TagPill tone="indigo">Floor {activeRoom.floor === 0 ? 'Ground' : activeRoom.floor}</TagPill>
                    {activeRoom.hasCctv && <TagPill tone="emerald"><Video className="h-3 w-3" /> CCTV</TagPill>}
                    {activeRoom.isAccessible && <TagPill tone="indigo"><Accessibility className="h-3 w-3" /> Accessible</TagPill>}
                    {activeRoom.isOverflow && <TagPill tone="amber">Overflow Room</TagPill>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeRoom.bundles.map((b) => (
                      <span
                        key={b.subjectCode}
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold text-white"
                        style={{ backgroundColor: b.colorHex }}
                      >
                        {b.shortName}: {b.count}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl p-4">
                  <div className="min-w-[420px]">
                    <div className="flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 bg-slate-100 border border-dashed border-slate-300 rounded-lg py-1.5 mb-4">
                      <Monitor className="h-3.5 w-3.5" /> Front of Room (Invigilator Desk)
                    </div>
                    <div
                      className="grid gap-4"
                      style={{ gridTemplateColumns: `repeat(${activeRoom.numColumns}, minmax(160px, 1fr))` }}
                    >
                      {Array.from({ length: activeRoom.numColumns }, (_, c) => {
                        const colRows = Number(activeRoom.colRowCounts?.[String(c)] ?? activeRoom.colRowCounts?.[c] ?? activeRoom.rowsPerCol);
                        return (
                        <div key={c} className="space-y-2">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">
                            Col {c + 1} ({colRows}r)
                          </p>
                          {Array.from({ length: colRows }, (_, r) => (
                            <div
                              key={r}
                              className="grid gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1.5"
                              style={{ gridTemplateColumns: `repeat(${activeRoom.benchCapacity}, minmax(0, 1fr))` }}
                            >
                              {Array.from({ length: activeRoom.benchCapacity }, (_, i) => {
                                const pos = i + 1;
                                const seat = activeRoom.seats.find(
                                  (s) => s.colIndex === c && s.rowIndex === r && s.seatPos === pos
                                );
                                if (!seat || seat.status !== 'OK') {
                                  return (
                                    <div key={pos} className="h-12 rounded-md border border-dashed border-rose-300 bg-rose-50 text-[10px] font-bold text-rose-500 flex items-center justify-center">
                                      {seat?.status || 'N/A'}
                                    </div>
                                  );
                                }
                                const occ = seat.occupant;
                                if (!occ) {
                                  return (
                                    <div key={pos} className="h-12 rounded-md border border-slate-200 bg-white text-[10px] text-slate-400 flex items-center justify-center">
                                      Empty
                                    </div>
                                  );
                                }
                                return (
                                  <div
                                    key={pos}
                                    className="h-12 rounded-md p-1 text-white flex flex-col items-center justify-center leading-tight shadow-sm relative"
                                    style={{ backgroundColor: occ.displayColor }}
                                    title={`${occ.register_no} — ${occ.full_name} (${occ.subject_code})${occ.special_needs !== 'NONE' ? ' [' + occ.special_needs + ']' : ''}`}
                                  >
                                    <span className="text-[10px] font-mono font-bold tracking-tight">
                                      {occ.register_no.slice(-5)}
                                    </span>
                                    <span className="text-[9px] font-semibold opacity-90">
                                      {occ.subject_short_name}
                                      {occ.special_needs !== 'NONE' ? ' ★' : ''}
                                      {occ.moved_from_seat_id ? ' ⇄' : ''}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disruption Modal */}
      <Modal
        open={disruptOpen}
        onClose={() => setDisruptOpen(false)}
        title="Exam-Morning Disruption Re-allocation"
        subtitle="Only affected seats/room will be re-seated. Every unaffected room stays pinned untouched."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleDisruption} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Disruption Type</label>
            <select
              value={disruptForm.disruptionType}
              onChange={(e) => setDisruptForm({ ...disruptForm, disruptionType: e.target.value, affectedSeatIds: [] })}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="ROOM_OUT_OF_ORDER">Entire Room Out of Order</option>
              <option value="SEATS_BROKEN">Specific Broken Bench / Seats</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Affected Room</label>
            <select
              value={disruptForm.targetRoomId}
              onChange={(e) => setDisruptForm({ ...disruptForm, targetRoomId: e.target.value, affectedSeatIds: [] })}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              {(activeDetail?.rooms || []).map((r) => (
                <option key={r.id} value={r.id}>{r.roomNumber} ({r.assignedCount} students seated)</option>
              ))}
            </select>
          </div>

          {disruptForm.disruptionType === 'SEATS_BROKEN' && disruptRoomObj && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Occupied/Broken Seats to Vacate ({disruptForm.affectedSeatIds.length} selected)
              </label>
              <div className="max-h-40 overflow-y-auto grid grid-cols-3 gap-1.5 border border-slate-200 rounded-lg p-2">
                {disruptRoomObj.seats
                  .filter((s) => s.status === 'OK' && s.occupant)
                  .map((s) => {
                    const checked = disruptForm.affectedSeatIds.includes(s.id);
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() =>
                          setDisruptForm((prev) => ({
                            ...prev,
                            affectedSeatIds: checked
                              ? prev.affectedSeatIds.filter((x) => x !== s.id)
                              : [...prev.affectedSeatIds, s.id],
                          }))
                        }
                        className={`text-[10px] font-mono px-2 py-1.5 rounded border text-left ${
                          checked
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reason Note (logged to Audit Log)</label>
            <input
              required
              value={disruptForm.reason}
              onChange={(e) => setDisruptForm({ ...disruptForm, reason: e.target.value })}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDisruptOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button
              type="submit"
              disabled={busy || (disruptForm.disruptionType === 'SEATS_BROKEN' && disruptForm.affectedSeatIds.length === 0)}
              className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50"
            >
              Re-seat Affected Only
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
