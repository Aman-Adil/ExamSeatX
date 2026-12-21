import { useEffect, useState } from 'react';
import { GraduationCap, Plus, UserCheck, Building2, Users } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import { apiRequest } from '../../api/client';

export default function DepartmentsHodPage() {
  const [departments, setDepartments] = useState([]);
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const [newDeptOpen, setNewDeptOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ code: '', name: '' });

  const [hodModalDept, setHodModalDept] = useState(null);
  const [mode, setMode] = useState('existing'); // existing | new
  const [selectedUserId, setSelectedUserId] = useState('');
  const [newHodForm, setNewHodForm] = useState({ fullName: '', email: '', password: 'Hod@123', phone: '' });

  async function load() {
    const [d, f] = await Promise.all([
      apiRequest('/admin/departments'),
      apiRequest('/admin/faculty'),
    ]);
    setDepartments(d);
    setStaff(f);
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);

  async function handleCreateDept(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/departments', { method: 'POST', body: deptForm });
      setNewDeptOpen(false);
      setDeptForm({ code: '', name: '' });
      setBanner('Department added.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  function openHodModal(dept) {
    setHodModalDept(dept);
    setMode('existing');
    setSelectedUserId(dept.hod_user_id || staff.find((u) => u.department_id === dept.id)?.id || staff[0]?.id || '');
    setNewHodForm({ fullName: '', email: '', password: 'Hod@123', phone: '' });
  }

  async function handleAssignHod(e) {
    e.preventDefault();
    setError('');
    setBanner('');
    try {
      const body = mode === 'existing' ? { userId: selectedUserId } : newHodForm;
      await apiRequest(`/admin/departments/${hodModalDept.id}/hod`, { method: 'PUT', body });
      setHodModalDept(null);
      setBanner(`HOD updated for ${hodModalDept.code}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AppShell
      title="Departments & HODs"
      subtitle="Assign each KTU department's HOD"
      actions={
        <button
          onClick={() => setNewDeptOpen(true)}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-2 rounded-lg"
        >
          <Plus className="h-3.5 w-3.5" /> Add Dept
        </button>
      }
    >
      {error && <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">{error}</div>}
      {banner && <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-700 font-medium">{banner}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {departments.map((d) => (
          <div key={d.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block text-xs font-extrabold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-md">
                    {d.code}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 mt-2">{d.name}</h3>
                </div>
                <GraduationCap className="h-5 w-5 text-slate-300" />
              </div>

              <div className="mt-4 rounded-xl bg-slate-50 border border-slate-100 p-3">
                <p className="text-[11px] text-slate-500 font-medium">Head of Department</p>
                {d.hod_name ? (
                  <>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">{d.hod_name}</p>
                    <p className="text-[11px] text-slate-500">{d.hod_email}</p>
                  </>
                ) : (
                  <p className="text-xs text-amber-600 font-semibold mt-0.5">Not assigned yet</p>
                )}
              </div>

              <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" /> {d.rooms_count} rooms</span>
                <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {d.staff_count} faculty</span>
              </div>
            </div>

            <button
              onClick={() => openHodModal(d)}
              className="mt-4 w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition"
            >
              <UserCheck className="h-3.5 w-3.5" /> {d.hod_name ? 'Change HOD' : 'Assign HOD'}
            </button>
          </div>
        ))}
      </div>

      {/* Add Dept Modal */}
      <Modal open={newDeptOpen} onClose={() => setNewDeptOpen(false)} title="Add Department" maxWidth="max-w-sm">
        <form onSubmit={handleCreateDept} className="space-y-4">
          <input required placeholder="Code (e.g., AI)" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 uppercase" />
          <input required placeholder="Department Name" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewDeptOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-bold bg-indigo-600 text-white rounded-lg">Save</button>
          </div>
        </form>
      </Modal>

      {/* Assign HOD Modal */}
      <Modal open={Boolean(hodModalDept)} onClose={() => setHodModalDept(null)} title={`Assign HOD — ${hodModalDept?.code || ''}`} maxWidth="max-w-md">
        <form onSubmit={handleAssignHod} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
            <button type="button" onClick={() => setMode('existing')} className={`py-1.5 rounded-md ${mode === 'existing' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}>
              Existing Faculty
            </button>
            <button type="button" onClick={() => setMode('new')} className={`py-1.5 rounded-md ${mode === 'new' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}>
              New HOD Account
            </button>
          </div>

          {mode === 'existing' ? (
            <select value={selectedUserId} onChange={(e) => setSelectedUserId(e.target.value)} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} ({u.department_code || '—'} · {u.role})
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-3">
              <input required placeholder="Full Name (e.g., Ms. Jesline)" value={newHodForm.fullName} onChange={(e) => setNewHodForm({ ...newHodForm, fullName: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
              <input required type="email" placeholder="Email" value={newHodForm.email} onChange={(e) => setNewHodForm({ ...newHodForm, email: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
              <input required type="password" placeholder="Password" value={newHodForm.password} onChange={(e) => setNewHodForm({ ...newHodForm, password: e.target.value })} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setHodModalDept(null)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-bold bg-indigo-600 text-white rounded-lg">Save HOD</button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
