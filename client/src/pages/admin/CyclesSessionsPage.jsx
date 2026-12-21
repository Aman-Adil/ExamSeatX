import { useEffect, useState } from 'react';
import { Plus, CalendarDays, Clock, KeyRound, DoorOpen, Users } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import { StatusBadge, TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function CyclesSessionsPage() {
  const [cycles, setCycles] = useState([]);
  const [selectedCycleId, setSelectedCycleId] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [allRooms, setAllRooms] = useState([]);
  const [error, setError] = useState('');

  const [cycleModal, setCycleModal] = useState(false);
  const [sessionModal, setSessionModal] = useState(false);
  const [roomsModalSession, setRoomsModalSession] = useState(null);
  const [selectedRoomsMap, setSelectedRoomsMap] = useState({});

  const [cycleForm, setCycleForm] = useState({ name: '', academicYr: '2026-27' });
  const [sessionForm, setSessionForm] = useState({
    name: '',
    examDate: '2026-12-29',
    slot: 'MORNING',
    reportingTime: '09:00',
    startTime: '09:30',
    endTime: '12:30',
    lookupVerificationMode: 'SESSION_CODE',
    accessCode: 'VJC2026',
  });

  async function loadCycles(preferId = null) {
    const list = await apiRequest('/admin/cycles');
    setCycles(list);
    const id = preferId || selectedCycleId || list[0]?.id || null;
    setSelectedCycleId(id);
    if (id) {
      const s = await apiRequest(`/admin/cycles/${id}/sessions`);
      setSessions(s);
    }
  }

  useEffect(() => {
    Promise.all([loadCycles(), apiRequest('/admin/rooms').then(setAllRooms)]).catch((e) =>
      setError(e.message)
    );
  }, []);

  async function selectCycle(id) {
    setSelectedCycleId(id);
    try {
      setSessions(await apiRequest(`/admin/cycles/${id}/sessions`));
    } catch (e) {
      setError(e.message);
    }
  }

  async function handleCreateCycle(e) {
    e.preventDefault();
    setError('');
    try {
      const created = await apiRequest('/admin/cycles', { method: 'POST', body: cycleForm });
      setCycleModal(false);
      setCycleForm({ name: '', academicYr: '2026-27' });
      await loadCycles(created.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateSession(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/sessions', {
        method: 'POST',
        body: { ...sessionForm, cycleId: selectedCycleId },
      });
      setSessionModal(false);
      setSessionForm({ ...sessionForm, name: '' });
      await selectCycle(selectedCycleId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function openSessionRoomsModal(session) {
    setError('');
    try {
      const existing = await apiRequest(`/admin/sessions/${session.id}/rooms`);
      const map = {};
      for (const r of existing) {
        map[r.room_id] = {
          enabled: true,
          isOverflow: r.is_overflow,
          requireCctv: r.require_cctv,
          roomStatus: r.room_status,
        };
      }
      setSelectedRoomsMap(map);
      setRoomsModalSession(session);
    } catch (e) {
      setError(e.message);
    }
  }

  async function saveSessionRooms() {
    const rooms = Object.entries(selectedRoomsMap)
      .filter(([, cfg]) => cfg.enabled)
      .map(([roomId, cfg]) => ({
        roomId,
        isOverflow: Boolean(cfg.isOverflow),
        requireCctv: Boolean(cfg.requireCctv),
        roomStatus: cfg.roomStatus || 'AVAILABLE',
      }));
    try {
      await apiRequest(`/admin/sessions/${roomsModalSession.id}/rooms`, {
        method: 'PUT',
        body: { rooms },
      });
      setRoomsModalSession(null);
      await selectCycle(selectedCycleId);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <AppShell
      title="Exam Cycles & Sessions"
      subtitle="Manage exam schedules, Morning/Afternoon slots, and session rooms"
      actions={
        <button
          onClick={() => setCycleModal(true)}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-2 rounded-lg transition"
        >
          <Plus className="h-3.5 w-3.5" /> New Cycle
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cycles list */}
        <div className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Exam Cycles</h2>
          {cycles.map((c) => (
            <button
              key={c.id}
              onClick={() => selectCycle(c.id)}
              className={`w-full text-left rounded-xl border p-4 transition ${
                c.id === selectedCycleId
                  ? 'bg-indigo-50/70 border-indigo-300 shadow-sm'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">{c.name}</p>
                <StatusBadge status={c.status} />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                AY {c.academic_yr} · {c.sessions_count} session(s) · {c.submitted_count}/{c.assignments_count} audited
              </p>
            </button>
          ))}
        </div>

        {/* Sessions panel */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Sessions in Selected Cycle
            </h2>
            {selectedCycleId && (
              <button
                onClick={() => setSessionModal(true)}
                className="inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg"
              >
                <Plus className="h-3.5 w-3.5" /> Add Session
              </button>
            )}
          </div>

          {sessions.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              No sessions scheduled in this cycle yet.
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div key={s.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{s.name}</h3>
                        <StatusBadge status={s.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-2">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5 text-indigo-500" />
                          {String(s.exam_date).slice(0, 10)} · <strong>{s.slot}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          Report {String(s.reporting_time).slice(0, 5)} · {String(s.start_time).slice(0, 5)}–{String(s.end_time).slice(0, 5)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                          Lookup: {s.lookup_verification_mode === 'DOB' ? 'DOB' : 'Access Code'}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => openSessionRoomsModal(s)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition"
                    >
                      <DoorOpen className="h-3.5 w-3.5" /> Assign Rooms ({s.rooms_count})
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-slate-100">
                    <TagPill tone="emerald">{s.available_seats_count} usable seats</TagPill>
                    <TagPill tone="indigo">
                      <Users className="h-3 w-3" /> {s.eligible_students_count} eligible
                    </TagPill>
                    {s.excluded_students_count > 0 && (
                      <TagPill tone="rose">{s.excluded_students_count} detained/excluded</TagPill>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Cycle Modal */}
      <Modal open={cycleModal} onClose={() => setCycleModal(false)} title="Create Exam Cycle" maxWidth="max-w-md">
        <form onSubmit={handleCreateCycle} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Cycle Name</label>
            <input
              required
              value={cycleForm.name}
              onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })}
              placeholder="e.g., S2/S4 Internal Series 1 — Mar 2027"
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
            <input
              required
              value={cycleForm.academicYr}
              onChange={(e) => setCycleForm({ ...cycleForm, academicYr: e.target.value })}
              placeholder="2026-27"
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCycleModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
              Create Cycle
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Session Modal */}
      <Modal open={sessionModal} onClose={() => setSessionModal(false)} title="Add Exam Session" maxWidth="max-w-lg">
        <form onSubmit={handleCreateSession} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Session Title</label>
            <input
              required
              value={sessionForm.name}
              onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })}
              placeholder="e.g., Day 2 — Systems & Networks (AN)"
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Exam Date</label>
              <input
                type="date"
                required
                value={sessionForm.examDate}
                onChange={(e) => setSessionForm({ ...sessionForm, examDate: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Slot</label>
              <select
                value={sessionForm.slot}
                onChange={(e) => setSessionForm({ ...sessionForm, slot: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="MORNING">MORNING (FN)</option>
                <option value="AFTERNOON">AFTERNOON (AN)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reporting</label>
              <input type="time" required value={sessionForm.reportingTime} onChange={(e) => setSessionForm({ ...sessionForm, reportingTime: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Start</label>
              <input type="time" required value={sessionForm.startTime} onChange={(e) => setSessionForm({ ...sessionForm, startTime: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">End</label>
              <input type="time" required value={sessionForm.endTime} onChange={(e) => setSessionForm({ ...sessionForm, endTime: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Student Lookup Verification</label>
              <select
                value={sessionForm.lookupVerificationMode}
                onChange={(e) => setSessionForm({ ...sessionForm, lookupVerificationMode: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="SESSION_CODE">Session Access Code</option>
                <option value="DOB">Date of Birth</option>
              </select>
            </div>
            {sessionForm.lookupVerificationMode === 'SESSION_CODE' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Access Code</label>
                <input
                  value={sessionForm.accessCode}
                  onChange={(e) => setSessionForm({ ...sessionForm, accessCode: e.target.value })}
                  placeholder="VJC2026"
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 uppercase"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSessionModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">Save Session</button>
          </div>
        </form>
      </Modal>

      {/* Session Rooms Modal */}
      <Modal
        open={Boolean(roomsModalSession)}
        onClose={() => setRoomsModalSession(null)}
        title={`Assign Rooms — ${roomsModalSession?.name || ''}`}
        subtitle="Select active exam rooms and optionally mark overflow rooms for disruption fallback."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
          {allRooms.map((r) => {
            const cfg = selectedRoomsMap[r.id] || { enabled: false, isOverflow: false, requireCctv: r.has_cctv };
            return (
              <div
                key={r.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${
                  cfg.enabled ? 'bg-indigo-50/50 border-indigo-200' : 'bg-white border-slate-200'
                }`}
              >
                <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-[180px]">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) =>
                      setSelectedRoomsMap({
                        ...selectedRoomsMap,
                        [r.id]: { ...cfg, enabled: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {r.room_number} <span className="text-xs font-normal text-slate-500">· {r.block_name}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {r.usable_seats} usable seats · Floor {r.floor} {r.has_cctv ? '· CCTV' : ''} {r.is_accessible ? '· Accessible' : ''}
                    </p>
                  </div>
                </label>

                {cfg.enabled && (
                  <div className="flex items-center gap-3 text-xs">
                    <label className="flex items-center gap-1 text-slate-700">
                      <input
                        type="checkbox"
                        checked={cfg.isOverflow}
                        onChange={(e) =>
                          setSelectedRoomsMap({
                            ...selectedRoomsMap,
                            [r.id]: { ...cfg, isOverflow: e.target.checked },
                          })
                        }
                        className="accent-amber-600"
                      />
                      Overflow
                    </label>
                    <label className="flex items-center gap-1 text-slate-700">
                      <input
                        type="checkbox"
                        checked={cfg.requireCctv}
                        onChange={(e) =>
                          setSelectedRoomsMap({
                            ...selectedRoomsMap,
                            [r.id]: { ...cfg, requireCctv: e.target.checked },
                          })
                        }
                        className="accent-indigo-600"
                      />
                      CCTV Pref
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-slate-100">
          <button onClick={() => setRoomsModalSession(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
          <button onClick={saveSessionRooms} className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
            Save Room Selection
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}
