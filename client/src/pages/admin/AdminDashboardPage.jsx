import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Armchair,
  Users,
  ClipboardCheck,
  CalendarDays,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import { StatusBadge } from '../../components/common/Badge';
import { apiRequest } from '../../api/client';

export default function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/admin/dashboard')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const counts = data?.counts || {};
  const tracker = data?.trackerSummary || { SUBMITTED: 0, IN_PROGRESS: 0, PENDING: 0, OVERDUE: 0, total: 0 };
  const pct = tracker.total > 0 ? Math.round((tracker.SUBMITTED / tracker.total) * 100) : 0;

  return (
    <AppShell
      title="Exam Cell Office"
      subtitle="VJCET · Overview"
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-slate-500 py-12 text-center">Loading dashboard...</div>
      ) : (
        <div className="space-y-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
                Active Rooms <Building2 className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{counts.rooms_count ?? 0}</p>
              <p className="text-xs text-slate-500 mt-0.5">Across {counts.blocks_count ?? 0} blocks</p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
                Usable Seats <Armchair className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{counts.total_usable_seats ?? 0}</p>
              <p className="text-xs text-slate-500 mt-0.5">Verified OK capacity</p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
                Faculty Auditors <Users className="h-4 w-4 text-sky-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{counts.faculty_count ?? 0}</p>
              <p className="text-xs text-slate-500 mt-0.5">{counts.checklist_count ?? 0} checklist items</p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
                Registered Students <CalendarDays className="h-4 w-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{counts.students_count ?? 0}</p>
              <p className="text-xs text-slate-500 mt-0.5">{counts.cycles_count ?? 0} exam cycle(s)</p>
            </div>
          </div>

          {/* Active Cycle Audit Progress */}
          {data?.activeCycle && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{data.activeCycle.name}</h2>
                    <StatusBadge status={data.activeCycle.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Academic Year {data.activeCycle.academic_yr} · Room Verification Progress
                  </p>
                </div>
                <Link
                  to="/office/tracker"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Open Tracker <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden mb-4">
                <div
                  className="h-full bg-indigo-600 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-bold text-emerald-900 text-sm">{tracker.SUBMITTED}</p>
                    <p className="text-emerald-700">Submitted</p>
                  </div>
                </div>
                <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 flex items-center gap-2.5">
                  <ClipboardCheck className="h-4 w-4 text-sky-600 shrink-0" />
                  <div>
                    <p className="font-bold text-sky-900 text-sm">{tracker.IN_PROGRESS}</p>
                    <p className="text-sky-700">In Progress</p>
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-center gap-2.5">
                  <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                  <div>
                    <p className="font-bold text-amber-900 text-sm">{tracker.PENDING}</p>
                    <p className="text-amber-700">Pending</p>
                  </div>
                </div>
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  <div>
                    <p className="font-bold text-rose-900 text-sm">{tracker.OVERDUE}</p>
                    <p className="text-rose-700">Overdue</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick Actions */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link
              to="/office/departments"
              className="group bg-white rounded-xl border border-slate-200 p-5 hover:border-indigo-300 hover:shadow-md transition"
            >
              <Users className="h-5 w-5 text-indigo-600 mb-3" />
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                Departments &amp; HODs
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Assign HODs for IT, CSE, ECE, ME, EEE &amp; CE.
              </p>
            </Link>

            <Link
              to="/office/allocation"
              className="group bg-white rounded-xl border border-slate-200 p-5 hover:border-indigo-300 hover:shadow-md transition"
            >
              <Armchair className="h-5 w-5 text-indigo-600 mb-3" />
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                2-Seater Seating
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Same class behind by register number, other class opposite end.
              </p>
            </Link>

            <Link
              to="/office/exports"
              className="group bg-white rounded-xl border border-slate-200 p-5 hover:border-indigo-300 hover:shadow-md transition"
            >
              <ClipboardCheck className="h-5 w-5 text-indigo-600 mb-3" />
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                PDFs &amp; QR Poster
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Print door sheets, attendance lists &amp; student QR.
              </p>
            </Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
