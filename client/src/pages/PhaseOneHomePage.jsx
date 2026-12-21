import { useEffect, useState } from 'react';
import { LogOut, ShieldCheck, Building2, Users, GraduationCap, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';

export default function PhaseOneHomePage() {
  const { user, logout } = useAuth();
  const [health, setHealth] = useState(null);

  useEffect(() => {
    apiRequest('/health').then(setHealth).catch(() => setHealth({ status: 'error' }));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-none">ExamSeatX</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {user?.role === 'ADMIN' ? 'Exam Cell Admin Portal' : 'Faculty Room Verification Portal'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-slate-800">{user?.fullName}</p>
              <p className="text-[11px] text-slate-500">{user?.email}</p>
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-rose-600 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-rose-200 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm mb-6">
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold mb-2">
            <CheckCircle2 className="h-4 w-4" />
            Phase 1 Complete — Foundation, PostgreSQL Schema, RBAC Auth &amp; Seed Ready
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Welcome, {user?.fullName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Signed in as <span className="font-semibold text-indigo-700">{user?.role}</span>
            {user?.departmentCode ? ` · ${user.departmentCode} Department` : ''}.
            Ready to build Phase 2 (Admin Setup &amp; Mobile Faculty Room Verification Portal).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-medium mb-2">
              <Building2 className="h-4 w-4 text-indigo-600" />
              Seeded Rooms
            </div>
            <p className="text-2xl font-bold text-slate-900">{health?.db?.rooms_count ?? '—'}</p>
            <p className="text-xs text-slate-500 mt-1">Across AB, MB &amp; PG blocks</p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-medium mb-2">
              <Users className="h-4 w-4 text-indigo-600" />
              Portal Users
            </div>
            <p className="text-2xl font-bold text-slate-900">{health?.db?.users_count ?? '—'}</p>
            <p className="text-xs text-slate-500 mt-1">1 Admin + 4 Faculty Auditors</p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-medium mb-2">
              <GraduationCap className="h-4 w-4 text-indigo-600" />
              Dummy Students
            </div>
            <p className="text-2xl font-bold text-slate-900">{health?.db?.students_count ?? '—'}</p>
            <p className="text-xs text-slate-500 mt-1">Incl. DSD/LSD, ARREAR, DETAINED</p>
          </div>
        </div>
      </main>
    </div>
  );
}
