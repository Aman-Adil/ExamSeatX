import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Users,
  Armchair,
  ClipboardCheck,
  UserPlus,
  Plus,
  Eye,
} from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import RoomGridEditor, { generateDefaultSeats } from '../../components/grid/RoomGridEditor';
import Countdown from '../../components/common/Countdown';
import { StatusBadge, TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

function SuitabilityPill({ status }) {
  if (status === 'SUITABLE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="h-3 w-3" /> Suitable
      </span>
    );
  }
  if (status === 'NOT_SUITABLE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="h-3 w-3" /> Not Suitable
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      <AlertTriangle className="h-3 w-3" /> Pending Check
    </span>
  );
}

export default function FacultyRoomsPage() {
  const { user } = useAuth();
  const isHod = user?.role === 'HOD';

  const [tab, setTab] = useState(isHod ? 'assign' : 'rooms'); // assign | teachers | rooms
  const [assignments, setAssignments] = useState([]);
  const [hodData, setHodData] = useState(null);
  const [savingRoomId, setSavingRoomId] = useState('');
  const [savedRoomId, setSavedRoomId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modals
  const [addTeacherOpen, setAddTeacherOpen] = useState(false);
  const [teacherForm, setTeacherForm] = useState({ fullName: '', email: '', phone: '', password: 'Faculty@123' });

  const [addRoomOpen, setAddRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState({
    roomNumber: '',
    blockId: '',
    floor: 0,
    hasCctv: true,
    numColumns: 3,
    rowsPerCol: 5,
    colRowCounts: { 0: 5, 1: 5, 2: 5 },
    seats: generateDefaultSeats(3, 5, 2, [], { 0: 5, 1: 5, 2: 5 }),
  });

  const [detailData, setDetailData] = useState(null);

  async function loadAll() {
    const tasks = [apiRequest('/faculty/assignments').then(setAssignments)];
    if (isHod) {
      tasks.push(
        apiRequest('/faculty/hod/department').then((d) => {
          setHodData(d);
          if (d.blocks?.[0]) {
            setRoomForm((p) => ({ ...p, blockId: p.blockId || d.blocks[0].id }));
          }
        })
      );
    }
    await Promise.all(tasks);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [isHod]);

  async function handleAssignTeacher(roomId, facultyId) {
    if (!facultyId || !hodData?.cycle?.id) return;
    setSavingRoomId(roomId);
    setError('');
    try {
      await apiRequest('/faculty/hod/assign', {
        method: 'POST',
        body: { cycleId: hodData.cycle.id, roomId, facultyId },
      });
      setSavedRoomId(roomId);
      setTimeout(() => setSavedRoomId(''), 1800);
      await loadAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setSavingRoomId('');
    }
  }

  async function handleCreateTeacher(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/faculty/hod/teachers', { method: 'POST', body: teacherForm });
      setAddTeacherOpen(false);
      setTeacherForm({ fullName: '', email: '', phone: '', password: 'Faculty@123' });
      setNotice('Teacher added to your department.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateRoom(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/faculty/hod/rooms', {
        method: 'POST',
        body: {
          roomNumber: roomForm.roomNumber,
          blockId: roomForm.blockId || null,
          floor: Number(roomForm.floor || 0),
          hasCctv: roomForm.hasCctv,
          numColumns: roomForm.numColumns,
          rowsPerCol: roomForm.rowsPerCol,
          colRowCounts: roomForm.colRowCounts,
          seats: roomForm.seats.map((s) => ({
            colIndex: s.colIndex,
            rowIndex: s.rowIndex,
            seatPos: s.seatPos,
            status: s.status,
          })),
        },
      });
      setAddRoomOpen(false);
      setRoomForm({
        roomNumber: '',
        blockId: hodData?.blocks?.[0]?.id || '',
        floor: 0,
        hasCctv: true,
        numColumns: 3,
        rowsPerCol: 5,
        colRowCounts: { 0: 5, 1: 5, 2: 5 },
        seats: generateDefaultSeats(3, 5, 2, [], { 0: 5, 1: 5, 2: 5 }),
      });
      setNotice('Classroom added.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function openRoomDetails(roomId) {
    setError('');
    try {
      setDetailData(await apiRequest(`/faculty/hod/rooms/${roomId}`));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <AppShell
      title={isHod ? `${user?.departmentCode || ''} HOD Portal` : 'My Exam Rooms'}
      subtitle={user?.fullName}
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-700 font-medium">
          {notice}
        </div>
      )}

      {/* HOD Simple Controls */}
      {isHod && (
        <div className="space-y-3 mb-5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAddTeacherOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
            >
              <UserPlus className="h-4 w-4" /> Add Teacher
            </button>
            <button
              type="button"
              onClick={() => setAddRoomOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-sm"
            >
              <Plus className="h-4 w-4" /> Add Classroom
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 bg-white border border-slate-200 rounded-xl shadow-sm text-xs font-bold">
            <button
              onClick={() => setTab('assign')}
              className={`py-2 rounded-lg transition ${tab === 'assign' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              Classrooms ({hodData?.rooms?.length ?? 0})
            </button>
            <button
              onClick={() => setTab('teachers')}
              className={`py-2 rounded-lg transition ${tab === 'teachers' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              Teachers ({hodData?.teachers?.length ?? 0})
            </button>
            <button
              onClick={() => setTab('rooms')}
              className={`py-2 rounded-lg transition ${tab === 'rooms' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              My Tasks ({assignments.length})
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center text-sm text-slate-500 py-10">Loading...</div>
      ) : tab === 'assign' && isHod && hodData ? (
        <div className="space-y-3">
          {hodData.rooms.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No classrooms yet. Click <strong>Add Classroom</strong> above.
            </div>
          ) : (
            hodData.rooms.map((r) => (
              <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{r.room_number}</h3>
                      <SuitabilityPill status={r.suitability} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.block_name} · Floor {r.floor === 0 ? 'G' : r.floor} · <strong>{r.usable_seats}</strong> usable seats (2-seater)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openRoomDetails(r.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> Details
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={r.assigned_faculty_id || ''}
                    disabled={savingRoomId === r.id}
                    onChange={(e) => handleAssignTeacher(r.id, e.target.value)}
                    className="flex-1 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">Assign teacher...</option>
                    {hodData.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} {t.role === 'HOD' ? '(HOD)' : ''}
                      </option>
                    ))}
                  </select>
                  {savedRoomId === r.id && <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />}
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'teachers' && isHod && hodData ? (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-sm">
          {hodData.teachers.map((t) => (
            <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {t.full_name}
                  {t.role === 'HOD' && <span className="ml-2 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">HOD</span>}
                </p>
                <p className="text-xs text-slate-500">{t.email}{t.phone ? ` · ${t.phone}` : ''}</p>
              </div>
              <Users className="h-4 w-4 text-slate-300 shrink-0" />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {assignments.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No rooms assigned to you yet.
            </div>
          ) : (
            assignments.map((a) => (
              <Link
                key={a.id}
                to={`/faculty/assignments/${a.id}`}
                className="block bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-emerald-300 transition"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">{a.room_number}</h2>
                      <StatusBadge status={a.effective_status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {a.block_name} · Floor {a.floor === 0 ? 'G' : a.floor}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 text-slate-400" />
                </div>

                <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100">
                  <TagPill tone="indigo">
                    <Armchair className="h-3 w-3" /> {a.usable_seats} seats (2-seater)
                  </TagPill>
                  <Countdown deadlineAt={a.deadline_at} status={a.status} />
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {/* Add Teacher Modal */}
      <Modal open={addTeacherOpen} onClose={() => setAddTeacherOpen(false)} title="Add Department Teacher" maxWidth="max-w-sm">
        <form onSubmit={handleCreateTeacher} className="space-y-3">
          <input required placeholder="Full Name (e.g., Ms. Kavya Nair)" value={teacherForm.fullName} onChange={(e) => setTeacherForm({ ...teacherForm, fullName: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <input required type="email" placeholder="Email (e.g., kavya.it@vjcet.ac.in)" value={teacherForm.email} onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <input placeholder="Phone (optional)" value={teacherForm.phone} onChange={(e) => setTeacherForm({ ...teacherForm, phone: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <input required minLength={6} type="password" placeholder="Login Password" value={teacherForm.password} onChange={(e) => setTeacherForm({ ...teacherForm, password: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddTeacherOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-bold bg-emerald-600 text-white rounded-lg">Add Teacher</button>
          </div>
        </form>
      </Modal>

      {/* Add Classroom Modal (with variable rows per column!) */}
      <Modal
        open={addRoomOpen}
        onClose={() => setAddRoomOpen(false)}
        title="Add Department Classroom"
        subtitle="2-seater exam benches · adjust rows per column individually"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateRoom} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <input required placeholder="Room No (e.g., IT-103)" value={roomForm.roomNumber} onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-3 py-2 uppercase" />
            <select value={roomForm.blockId} onChange={(e) => setRoomForm({ ...roomForm, blockId: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-2.5 py-2">
              {(hodData?.blocks || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input type="number" min={0} max={10} placeholder="Floor" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-3 py-2" />
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 px-2">
              <input type="checkbox" checked={roomForm.hasCctv} onChange={(e) => setRoomForm({ ...roomForm, hasCctv: e.target.checked })} className="accent-emerald-600" />
              CCTV
            </label>
          </div>

          <RoomGridEditor
            numColumns={roomForm.numColumns}
            rowsPerCol={roomForm.rowsPerCol}
            colRowCounts={roomForm.colRowCounts}
            benchCapacity={2}
            seats={roomForm.seats}
            onChangeLayout={(dims) => setRoomForm((prev) => ({ ...prev, ...dims }))}
            onChangeSeats={(seats) => setRoomForm((prev) => ({ ...prev, seats }))}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setAddRoomOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg">Save Classroom</button>
          </div>
        </form>
      </Modal>

      {/* Classroom Detailed View Modal (Map + Checklist + Suitability) */}
      <Modal
        open={Boolean(detailData)}
        onClose={() => setDetailData(null)}
        title={`Room ${detailData?.room?.room_number || ''}`}
        subtitle={`${detailData?.room?.block_name || ''} · Floor ${detailData?.room?.floor === 0 ? 'G' : detailData?.room?.floor || 0}`}
        maxWidth="max-w-3xl"
      >
        {detailData && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <SuitabilityPill status={detailData.suitability} />
                <TagPill tone="indigo">
                  {detailData.blueprint?.usable_seats ?? 0}/{detailData.blueprint?.total_seats ?? 0} usable seats
                </TagPill>
              </div>
              {detailData.assignment?.faculty_name && (
                <span className="text-xs text-slate-500">
                  Checked by <strong>{detailData.assignment.faculty_name}</strong>
                </span>
              )}
            </div>

            {detailData.blueprint && (
              <RoomGridEditor
                numColumns={detailData.blueprint.num_columns}
                rowsPerCol={detailData.blueprint.rows_per_col}
                colRowCounts={detailData.blueprint.col_row_counts}
                benchCapacity={detailData.blueprint.bench_capacity}
                seats={detailData.seats}
                readOnly
              />
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Checklist Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {detailData.checklist.map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-800">{item.label}</span>
                    {item.value_bool === true ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold"><CheckCircle2 className="h-3.5 w-3.5" /> Yes</span>
                    ) : item.value_bool === false ? (
                      <span className="inline-flex items-center gap-1 text-rose-700 font-bold"><XCircle className="h-3.5 w-3.5" /> No</span>
                    ) : (
                      <span className="text-slate-400">Not checked</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {detailData.assignment?.notes && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <strong>Remarks:</strong> {detailData.assignment.notes}
              </div>
            )}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
