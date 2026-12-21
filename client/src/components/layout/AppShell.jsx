import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  LayoutDashboard,
  GraduationCap,
  Building2,
  Cpu,
  Printer,
  LogOut,
  Menu,
  X,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const OFFICE_NAV = [
  { to: '/office', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/office/departments', label: 'Depts & HODs', icon: GraduationCap },
  { to: '/office/facilities', label: 'Rooms', icon: Building2 },
  { to: '/office/allocation', label: 'Seating', icon: Cpu },
  { to: '/office/exports', label: 'Print & Publish', icon: Printer },
];

export default function AppShell({ children, title, subtitle, actions }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isOffice = user?.role === 'ADMIN';

  async function handleLogout() {
    await logout();
    navigate(isOffice ? '/office/login' : '/faculty/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Office Sidebar */}
      {isOffice && (
        <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-200">
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-white leading-none">ExamSeatX</p>
              <p className="text-[10px] text-slate-400 mt-0.5">Exam Cell Office</p>
            </div>
          </div>

          <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
            {OFFICE_NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition ${
                    isActive
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="p-3 border-t border-slate-800">
            <p className="text-xs font-semibold text-white truncate px-1">{user?.fullName}</p>
            <button
              onClick={handleLogout}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-rose-600/80 py-1.5 rounded-lg transition"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </aside>
      )}

      {/* Office Mobile Drawer */}
      {isOffice && mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-60 bg-slate-900 text-slate-200 flex flex-col">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
              <span className="text-sm font-bold text-white">Exam Cell Office</span>
              <button onClick={() => setMobileOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
              {OFFICE_NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium ${
                      isActive ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" /> {label}
                </NavLink>
              ))}
            </nav>
            <div className="p-3 border-t border-slate-800">
              <button onClick={handleLogout} className="w-full text-xs font-medium text-slate-200 bg-slate-800 py-2 rounded-lg">
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main */}
      <div className={`flex-1 flex flex-col min-w-0 ${isOffice ? 'lg:pl-60' : ''}`}>
        <header className={`sticky top-0 z-30 border-b backdrop-blur ${isOffice ? 'bg-white/95 border-slate-200' : 'bg-emerald-700 text-white border-emerald-800'}`}>
          <div className={`${!isOffice ? 'max-w-3xl mx-auto' : ''} px-4 sm:px-6 h-14 flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2.5 min-w-0">
              {isOffice ? (
                <button onClick={() => setMobileOpen(true)} className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
                  <Menu className="h-5 w-5" />
                </button>
              ) : (
                <Smartphone className="h-5 w-5 text-emerald-100 shrink-0" />
              )}
              <div className="min-w-0">
                <h1 className={`text-sm sm:text-base font-bold truncate leading-tight ${isOffice ? 'text-slate-900' : 'text-white'}`}>
                  {title || 'ExamSeatX'}
                </h1>
                {subtitle && (
                  <p className={`text-[11px] truncate ${isOffice ? 'text-slate-500' : 'text-emerald-100'}`}>
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {actions}
              {!isOffice && (
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 px-2.5 py-1.5 rounded-lg transition"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Exit</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className={`flex-1 w-full ${!isOffice ? 'max-w-3xl mx-auto' : ''} p-4 sm:p-5`}>
          {children}
        </main>
      </div>
    </div>
  );
}
