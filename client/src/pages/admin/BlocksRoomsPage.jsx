import { useEffect, useState } from 'react';
import {
  Plus,
  Building2,
  ListChecks,
  Users,
  Video,
  Accessibility,
  Edit3,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import RoomGridEditor, { generateDefaultSeats } from '../../components/grid/RoomGridEditor';
import { TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function BlocksRoomsPage() {
  const [tab, setTab] = useState('rooms'); // rooms | checklists | faculty
  const [blocks, setBlocks] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [checklists, setChecklists] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [error, setError] = useState('');

  // Modals
  const [blockModal, setBlockModal] = useState(false);
  const [blockForm, setBlockForm] = useState({ code: '', name: '' });

  const [roomModal, setRoomModal] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [roomForm, setRoomForm] = useState({
    blockId: '',
    departmentId: '',
    roomNumber: '',
    floor: 0,
    isAccessible: false,
    hasCctv: true,
    numColumns: 3,
    rowsPerCol: 5,
    colRowCounts: null,
    benchCapacity: 2,
    seats: generateDefaultSeats(3, 5, 2),
  });

  const [checklistModal, setChecklistModal] = useState(false);
  const [checklistForm, setChecklistForm] = useState({
    itemKey: '',
    label: '',
    category: 'INFRA',
    inputType: 'BOOLEAN',
    isRequired: true,
    displayOrder: 10,
    mapsToFlag: '',
  });

  const [facultyModal, setFacultyModal] = useState(false);
  const [facultyForm, setFacultyForm] = useState({
    fullName: '',
    email: '',
    password: '',
    departmentId: '',
    phone: '',
  });

  async function loadAll() {
    const [b, d, r, c, f] = await Promise.all([
      apiRequest('/admin/blocks'),
      apiRequest('/admin/departments'),
      apiRequest('/admin/rooms'),
      apiRequest('/admin/checklists'),
      apiRequest('/admin/faculty'),
    ]);
    setBlocks(b);
    setDepartments(d);
    setRooms(r);
    setChecklists(c);
    setFaculty(f);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message));
  }, []);

  function openNewRoom() {
    setEditingRoom(null);
    setRoomForm({
      blockId: blocks[0]?.id || '',
      departmentId: departments[0]?.id || '',
      roomNumber: '',
      floor: 0,
      isAccessible: false,
      hasCctv: true,
      numColumns: 3,
      rowsPerCol: 5,
      benchCapacity: 2,
      seats: generateDefaultSeats(3, 5, 2),
    });
    setRoomModal(true);
  }

  async function openEditRoom(roomId) {
    setError('');
    try {
      const detail = await apiRequest(`/admin/rooms/${roomId}`);
      const bp = detail.blueprint;
      setEditingRoom(detail.room);
      setRoomForm({
        blockId: detail.room.block_id,
        departmentId: detail.room.department_id || '',
        roomNumber: detail.room.room_number,
        floor: detail.room.floor,
        isAccessible: detail.room.is_accessible,
        hasCctv: detail.room.has_cctv,
        numColumns: bp?.num_columns || 3,
        rowsPerCol: bp?.rows_per_col || 5,
        colRowCounts: bp?.col_row_counts || null,
        benchCapacity: bp?.bench_capacity || 2,
        seats: detail.seats || generateDefaultSeats(3, 5, 2),
      });
      setRoomModal(true);
    } catch (e) {
      setError(e.message);
    }
  }

  async function saveRoom(e) {
    e.preventDefault();
    setError('');
    try {
      if (editingRoom) {
        await apiRequest(`/admin/rooms/${editingRoom.id}`, {
          method: 'PATCH',
          body: {
            blockId: roomForm.blockId,
            departmentId: roomForm.departmentId || null,
            roomNumber: roomForm.roomNumber,
            floor: Number(roomForm.floor),
            isAccessible: roomForm.isAccessible,
            hasCctv: roomForm.hasCctv,
            blueprint: {
              numColumns: roomForm.numColumns,
              rowsPerCol: roomForm.rowsPerCol,
              colRowCounts: roomForm.colRowCounts || null,
              benchCapacity: roomForm.benchCapacity,
              seats: roomForm.seats.map((s) => ({
                colIndex: s.colIndex,
                rowIndex: s.rowIndex,
                seatPos: s.seatPos,
                status: s.status,
              })),
              changeNote: 'Blueprint updated from Admin portal',
            },
          },
        });
      } else {
        await apiRequest('/admin/rooms', {
          method: 'POST',
          body: {
            blockId: roomForm.blockId,
            departmentId: roomForm.departmentId || null,
            roomNumber: roomForm.roomNumber,
            floor: Number(roomForm.floor),
            isAccessible: roomForm.isAccessible,
            hasCctv: roomForm.hasCctv,
            numColumns: roomForm.numColumns,
            rowsPerCol: roomForm.rowsPerCol,
            colRowCounts: roomForm.colRowCounts || null,
            benchCapacity: roomForm.benchCapacity,
            seats: roomForm.seats.map((s) => ({
              colIndex: s.colIndex,
              rowIndex: s.rowIndex,
              seatPos: s.seatPos,
              status: s.status,
            })),
          },
        });
      }
      setRoomModal(false);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveBlock(e) {
    e.preventDefault();
    try {
      await apiRequest('/admin/blocks', { method: 'POST', body: blockForm });
      setBlockModal(false);
      setBlockForm({ code: '', name: '' });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveChecklist(e) {
    e.preventDefault();
    try {
      await apiRequest('/admin/checklists', {
        method: 'POST',
        body: {
          ...checklistForm,
          mapsToFlag: checklistForm.mapsToFlag || null,
        },
      });
      setChecklistModal(false);
      setChecklistForm({ itemKey: '', label: '', category: 'INFRA', inputType: 'BOOLEAN', isRequired: true, displayOrder: 10, mapsToFlag: '' });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleChecklistActive(item) {
    try {
      await apiRequest(`/admin/checklists/${item.id}`, {
        method: 'PATCH',
        body: { isActive: !item.is_active },
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveFaculty(e) {
    e.preventDefault();
    try {
      await apiRequest('/admin/faculty', {
        method: 'POST',
        body: { ...facultyForm, departmentId: facultyForm.departmentId || null },
      });
      setFacultyModal(false);
      setFacultyForm({ fullName: '', email: '', password: '', departmentId: '', phone: '' });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AppShell
      title="Rooms & Checklists"
      subtitle="Manage classrooms and verification status"
      actions={
        <div className="flex items-center gap-1.5">
          <Link to="/office/tracker" className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50">
            Audit Status
          </Link>
          <Link to="/office/cycles" className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50">
            Sessions
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1">
          {[
            { id: 'rooms', label: `Blocks & Rooms (${rooms.length})`, icon: Building2 },
            { id: 'checklists', label: `Dynamic Checklists (${checklists.length})`, icon: ListChecks },
            { id: 'faculty', label: `Faculty Auditors (${faculty.length})`, icon: Users },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {tab === 'rooms' && (
            <>
              <button onClick={() => setBlockModal(true)} className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> Block
              </button>
              <button onClick={openNewRoom} className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
                <Plus className="h-3.5 w-3.5" /> Room Blueprint
              </button>
            </>
          )}
          {tab === 'checklists' && (
            <button onClick={() => setChecklistModal(true)} className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
              <Plus className="h-3.5 w-3.5" /> Add Checklist Item
            </button>
          )}
          {tab === 'faculty' && (
            <button onClick={() => setFacultyModal(true)} className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
              <Plus className="h-3.5 w-3.5" /> Add Faculty
            </button>
          )}
        </div>
      </div>

      {/* Rooms Tab */}
      {tab === 'rooms' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {blocks.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700">
                <strong className="text-indigo-700">{b.code}</strong> · {b.name} ({b.rooms_count} rooms)
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {rooms.map((r) => (
              <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{r.room_number}</h3>
                      <p className="text-xs text-slate-500">
                        {r.block_name} · Floor {r.floor === 0 ? 'Ground' : r.floor} · {r.department_code || 'General'}
                      </p>
                    </div>
                    <TagPill tone="indigo">v{r.blueprint_version || 1}</TagPill>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-3 text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                    <div>
                      <span className="text-slate-500">Layout:</span>{' '}
                      <strong className="text-slate-800">{r.num_columns}×{r.rows_per_col} ({r.bench_capacity}-seat)</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Usable:</span>{' '}
                      <strong className="text-emerald-700">{r.usable_seats}/{r.total_seats}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {r.has_cctv && (
                      <TagPill tone="emerald"><Video className="h-3 w-3" /> CCTV</TagPill>
                    )}
                    {r.is_accessible && (
                      <TagPill tone="indigo"><Accessibility className="h-3 w-3" /> Accessible</TagPill>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => openEditRoom(r.id)}
                  className="mt-4 w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition"
                >
                  <Edit3 className="h-3.5 w-3.5" /> View / Edit Blueprint
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Checklists Tab */}
      {tab === 'checklists' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Label</th>
                  <th className="px-4 py-3">Key</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Flags</th>
                  <th className="px-4 py-3 text-right">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {checklists.map((item) => (
                  <tr key={item.id} className={item.is_active ? '' : 'opacity-50 bg-slate-50'}>
                    <td className="px-4 py-3 font-mono text-slate-500">{item.display_order}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{item.label}</td>
                    <td className="px-4 py-3 font-mono text-slate-500">{item.item_key}</td>
                    <td className="px-4 py-3"><TagPill>{item.category}</TagPill></td>
                    <td className="px-4 py-3">{item.input_type}</td>
                    <td className="px-4 py-3 space-x-1">
                      {item.is_required && <TagPill tone="amber">Required</TagPill>}
                      {item.maps_to_flag && <TagPill tone="indigo">→ {item.maps_to_flag}</TagPill>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => toggleChecklistActive(item)}
                        className="inline-flex items-center text-slate-600 hover:text-indigo-600"
                        title="Toggle active"
                      >
                        {item.is_active ? (
                          <ToggleRight className="h-6 w-6 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="h-6 w-6 text-slate-400" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Faculty Tab */}
      {tab === 'faculty' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Assigned Rooms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {faculty.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{f.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{f.email}</td>
                    <td className="px-4 py-3"><TagPill tone="indigo">{f.department_code || '—'}</TagPill></td>
                    <td className="px-4 py-3 text-slate-500">{f.phone || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">{f.total_assignments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Block Modal */}
      <Modal open={blockModal} onClose={() => setBlockModal(false)} title="Create Academic Block" maxWidth="max-w-sm">
        <form onSubmit={saveBlock} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Block Code</label>
            <input required value={blockForm.code} onChange={(e) => setBlockForm({ ...blockForm, code: e.target.value })} placeholder="e.g., SB" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 uppercase" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Block Name</label>
            <input required value={blockForm.name} onChange={(e) => setBlockForm({ ...blockForm, name: e.target.value })} placeholder="e.g., Science Block" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBlockModal(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">Save Block</button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Room Blueprint Modal */}
      <Modal
        open={roomModal}
        onClose={() => setRoomModal(false)}
        title={editingRoom ? `Edit Room & Blueprint — ${editingRoom.room_number}` : 'Create Room & Blueprint'}
        subtitle="Configure room metadata and tap seats on the grid to mark OK / Broken / Missing."
        maxWidth="max-w-4xl"
      >
        <form onSubmit={saveRoom} className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Block</label>
              <select required value={roomForm.blockId} onChange={(e) => setRoomForm({ ...roomForm, blockId: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2">
                {blocks.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
              <select value={roomForm.departmentId} onChange={(e) => setRoomForm({ ...roomForm, departmentId: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2">
                <option value="">General</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Room Number</label>
              <input required value={roomForm.roomNumber} onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })} placeholder="AB-103" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 uppercase" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Floor (0=Ground)</label>
              <input type="number" min={0} max={10} value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={roomForm.hasCctv} onChange={(e) => setRoomForm({ ...roomForm, hasCctv: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
              CCTV Enabled
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={roomForm.isAccessible} onChange={(e) => setRoomForm({ ...roomForm, isAccessible: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
              Ground Floor / Wheelchair Accessible
            </label>
          </div>

          <RoomGridEditor
            numColumns={roomForm.numColumns}
            rowsPerCol={roomForm.rowsPerCol}
            colRowCounts={roomForm.colRowCounts}
            benchCapacity={roomForm.benchCapacity}
            seats={roomForm.seats}
            onChangeLayout={(dims) => setRoomForm((prev) => ({ ...prev, ...dims }))}
            onChangeSeats={(seats) => setRoomForm((prev) => ({ ...prev, seats }))}
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setRoomModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
              {editingRoom ? 'Save New Blueprint Version' : 'Create Room'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Dynamic Checklist Item Modal */}
      <Modal open={checklistModal} onClose={() => setChecklistModal(false)} title="Add Dynamic Audit Checklist Item" maxWidth="max-w-md">
        <form onSubmit={saveChecklist} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Question / Label</label>
            <input required value={checklistForm.label} onChange={(e) => setChecklistForm({ ...checklistForm, label: e.target.value })} placeholder="e.g., Drinking Water Dispenser Accessible" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unique Key</label>
              <input required value={checklistForm.itemKey} onChange={(e) => setChecklistForm({ ...checklistForm, itemKey: e.target.value })} placeholder="water_available" className="w-full text-sm font-mono border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select value={checklistForm.category} onChange={(e) => setChecklistForm({ ...checklistForm, category: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2">
                <option value="INFRA">INFRA</option>
                <option value="SECURITY">SECURITY</option>
                <option value="ACCESSIBILITY">ACCESSIBILITY</option>
                <option value="GENERAL">GENERAL</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Input Type</label>
              <select value={checklistForm.inputType} onChange={(e) => setChecklistForm({ ...checklistForm, inputType: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2">
                <option value="BOOLEAN">Yes / No Checkbox</option>
                <option value="TEXT">Text Note</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Auto-Sync Room Flag</label>
              <select value={checklistForm.mapsToFlag} onChange={(e) => setChecklistForm({ ...checklistForm, mapsToFlag: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2">
                <option value="">None</option>
                <option value="has_cctv">CCTV Enabled</option>
                <option value="is_accessible">Accessible</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={checklistForm.isRequired} onChange={(e) => setChecklistForm({ ...checklistForm, isRequired: e.target.checked })} className="accent-indigo-600" />
            Required before Faculty can submit
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setChecklistModal(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">Add Item</button>
          </div>
        </form>
      </Modal>

      {/* Add Faculty Modal */}
      <Modal open={facultyModal} onClose={() => setFacultyModal(false)} title="Add Faculty Auditor Account" maxWidth="max-w-md">
        <form onSubmit={saveFaculty} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input required value={facultyForm.fullName} onChange={(e) => setFacultyForm({ ...facultyForm, fullName: e.target.value })} placeholder="Prof. Maya Nair" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
            <input type="email" required value={facultyForm.email} onChange={(e) => setFacultyForm({ ...facultyForm, email: e.target.value })} placeholder="maya.nair@vjcet.ac.in" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Temp Password</label>
              <input type="password" minLength={6} required value={facultyForm.password} onChange={(e) => setFacultyForm({ ...facultyForm, password: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
              <select value={facultyForm.departmentId} onChange={(e) => setFacultyForm({ ...facultyForm, departmentId: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2">
                <option value="">—</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone (optional)</label>
            <input value={facultyForm.phone} onChange={(e) => setFacultyForm({ ...facultyForm, phone: e.target.value })} placeholder="+91-9447000200" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFacultyModal(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">Create Account</button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
