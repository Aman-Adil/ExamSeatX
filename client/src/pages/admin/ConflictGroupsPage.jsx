import { useEffect, useState } from 'react';
import { Plus, Sparkles, Trash2, Check, X, GitMerge } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import Modal from '../../components/common/Modal';
import { TagPill } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

const COLORS = ['#E11D48', '#4F46E5', '#0D9488', '#D97706', '#7C3AED', '#2563EB', '#059669'];

export default function ConflictGroupsPage() {
  const [cycles, setCycles] = useState([]);
  const [cycleId, setCycleId] = useState('');
  const [groups, setGroups] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ groupCode: '', name: '', colorHex: COLORS[0] });

  const [editGroup, setEditGroup] = useState(null);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);

  async function loadCycleData(id) {
    if (!id) return;
    const [g, s, sg] = await Promise.all([
      apiRequest(`/admin/cycles/${id}/conflict-groups`),
      apiRequest(`/admin/cycles/${id}/subjects`),
      apiRequest(`/admin/cycles/${id}/conflict-suggestions`),
    ]);
    setGroups(g);
    setSubjects(s);
    setSuggestions(sg);
  }

  useEffect(() => {
    apiRequest('/admin/cycles')
      .then((list) => {
        setCycles(list);
        if (list[0]) {
          setCycleId(list[0].id);
          return loadCycleData(list[0].id);
        }
        return undefined;
      })
      .catch((e) => setError(e.message));
  }, []);

  async function handleCreateGroup(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/admin/cycles/${cycleId}/conflict-groups`, { method: 'POST', body: form });
      setCreateOpen(false);
      setForm({ groupCode: '', name: '', colorHex: COLORS[(groups.length + 1) % COLORS.length] });
      await loadCycleData(cycleId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteGroup(groupId) {
    if (!window.confirm('Delete this conflict group? Mapped subjects will become independent.')) return;
    try {
      await apiRequest(`/admin/conflict-groups/${groupId}`, { method: 'DELETE' });
      await loadCycleData(cycleId);
    } catch (err) {
      setError(err.message);
    }
  }

  function openEditSubjects(group) {
    setEditGroup(group);
    setSelectedSubjectIds((group.subjects || []).map((s) => s.id));
  }

  async function saveGroupSubjects() {
    try {
      await apiRequest(`/admin/conflict-groups/${editGroup.id}/subjects`, {
        method: 'PUT',
        body: { subjectIds: selectedSubjectIds },
      });
      setEditGroup(null);
      await loadCycleData(cycleId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function runFuzzyScan() {
    setScanning(true);
    setError('');
    try {
      await apiRequest(`/admin/cycles/${cycleId}/conflict-suggestions/generate`, {
        method: 'POST',
        body: { threshold: 0.35 },
      });
      await loadCycleData(cycleId);
    } catch (err) {
      setError(err.message);
    } finally {
      setScanning(false);
    }
  }

  async function resolveSuggestion(id, decision) {
    try {
      await apiRequest(`/admin/conflict-suggestions/${id}/resolve`, {
        method: 'POST',
        body: { decision },
      });
      await loadCycleData(cycleId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AppShell
      title="Conflict Equivalence Groups"
      subtitle="Prevent overlapping papers (e.g., DSD & LSD) from being seated adjacent to each other"
      actions={
        <div className="flex items-center gap-2">
          <button
            onClick={runFuzzyScan}
            disabled={scanning || !cycleId}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {scanning ? 'Scanning...' : 'Find Similar Subjects'}
          </button>
          <button
            onClick={() => setCreateOpen(true)}
            disabled={!cycleId}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" /> New Group
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="mb-5">
        <select
          value={cycleId}
          onChange={(e) => {
            setCycleId(e.target.value);
            loadCycleData(e.target.value);
          }}
          className="text-xs font-semibold bg-white border border-slate-300 rounded-lg px-3 py-2"
        >
          {cycles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {/* Fuzzy Suggestions Banner */}
      {suggestions.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm mb-6 overflow-hidden">
          <div className="px-4 py-3 bg-amber-50/70 border-b border-amber-100 flex items-center gap-2 text-xs font-bold text-amber-900">
            <Sparkles className="h-4 w-4 text-amber-600" />
            Fuzzy Similarity Pair Suggestions
          </div>
          <div className="divide-y divide-slate-100">
            {suggestions.map((sg) => (
              <div key={sg.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-slate-900">
                    {sg.subject_a_short} ({sg.subject_a_code}) ↔ {sg.subject_b_short} ({sg.subject_b_code})
                    <span className="ml-2 text-amber-700 font-semibold">
                      {Math.round(Number(sg.similarity_score) * 100)}% match
                    </span>
                  </p>
                  <p className="text-slate-500 mt-0.5">{sg.reason}</p>
                </div>
                {sg.status === 'PENDING' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => resolveSuggestion(sg.id, 'ACCEPT')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" /> Group Pair
                    </button>
                    <button
                      onClick={() => resolveSuggestion(sg.id, 'DISMISS')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 font-semibold hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" /> Dismiss
                    </button>
                  </div>
                ) : (
                  <TagPill tone={sg.status === 'ACCEPTED' ? 'emerald' : 'slate'}>{sg.status}</TagPill>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Groups Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
        {groups.map((g) => (
          <div key={g.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 rounded-full shrink-0" style={{ backgroundColor: g.color_hex }} />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{g.group_code}</h3>
                    <p className="text-xs text-slate-500">{g.name}</p>
                  </div>
                </div>
                <button
                  onClick={() => handleDeleteGroup(g.id)}
                  className="text-slate-400 hover:text-rose-600 p-1"
                  title="Delete group"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 mt-3">
                {g.subjects.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">No subjects mapped yet</span>
                ) : (
                  g.subjects.map((sub) => (
                    <span
                      key={sub.id}
                      className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold text-white"
                      style={{ backgroundColor: g.color_hex }}
                    >
                      {sub.short_name} · {sub.code}
                    </span>
                  ))
                )}
              </div>
            </div>

            <button
              onClick={() => openEditSubjects(g)}
              className="mt-4 w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <GitMerge className="h-3.5 w-3.5" /> Manage Mapped Subjects
            </button>
          </div>
        ))}
      </div>

      {/* All Subjects Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
          All Subjects in Cycle ({subjects.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-slate-100">
              {subjects.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{s.code}</td>
                  <td className="px-4 py-2.5 font-semibold text-indigo-700">{s.short_name}</td>
                  <td className="px-4 py-2.5 text-slate-700">{s.name}</td>
                  <td className="px-4 py-2.5 text-slate-500">{s.student_count} eligible students</td>
                  <td className="px-4 py-2.5 text-right">
                    {s.group_code ? (
                      <span
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white"
                        style={{ backgroundColor: s.color_hex }}
                      >
                        {s.group_code}
                      </span>
                    ) : (
                      <TagPill>Independent</TagPill>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Group Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Conflict Equivalence Group" maxWidth="max-w-md">
        <form onSubmit={handleCreateGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Group Code</label>
            <input required value={form.groupCode} onChange={(e) => setForm({ ...form, groupCode: e.target.value })} placeholder="e.g., GRP-MATH" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 uppercase" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Group Name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Discrete & Applied Maths" className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Color Tag</label>
            <div className="flex gap-2">
              {COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setForm({ ...form, colorHex: hex })}
                  className={`h-7 w-7 rounded-full border-2 transition ${form.colorHex === hex ? 'border-slate-900 scale-110' : 'border-transparent'}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">Create Group</button>
          </div>
        </form>
      </Modal>

      {/* Edit Mapped Subjects Modal */}
      <Modal
        open={Boolean(editGroup)}
        onClose={() => setEditGroup(null)}
        title={`Map Subjects — ${editGroup?.group_code || ''}`}
        subtitle="Any two subjects in the same group will never be placed adjacent during seat allocation."
        maxWidth="max-w-lg"
      >
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {subjects.map((s) => {
            const checked = selectedSubjectIds.includes(s.id);
            return (
              <label key={s.id} className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedSubjectIds((prev) =>
                        e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                      )
                    }
                    className="h-4 w-4 accent-indigo-600"
                  />
                  <div>
                    <p className="font-bold text-slate-900">{s.short_name} · {s.code}</p>
                    <p className="text-slate-500">{s.name}</p>
                  </div>
                </div>
                <span className="text-slate-400">{s.student_count} students</span>
              </label>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-slate-100">
          <button onClick={() => setEditGroup(null)} className="px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
          <button onClick={saveGroupSubjects} className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">Save Mapping</button>
        </div>
      </Modal>
    </AppShell>
  );
}
