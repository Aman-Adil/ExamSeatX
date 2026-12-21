import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Building2, Smartphone, ArrowRight, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage({ defaultPortal = 'office' }) {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [portal, setPortal] = useState(defaultPortal); // 'office' | 'faculty'
  const [email, setEmail] = useState(
    defaultPortal === 'faculty' ? 'jesline.it@vjcet.ac.in' : 'admin@vjcet.ac.in'
  );
  const [password, setPassword] = useState(defaultPortal === 'faculty' ? 'Hod@123' : 'Admin@123');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function switchPortal(next) {
    setPortal(next);
    setError('');
    if (next === 'office') {
      setEmail('admin@vjcet.ac.in');
      setPassword('Admin@123');
    } else {
      setEmail('jesline.it@vjcet.ac.in');
      setPassword('Hod@123');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      navigate(user.role === 'ADMIN' ? '/office' : '/faculty', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const isOffice = portal === 'office';

  return (
    <div
      className={`min-h-screen flex items-center justify-center p-4 transition-colors ${
        isOffice
          ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900'
          : 'bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-900'
      }`}
    >
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-white tracking-tight">ExamSeatX · VJCET</h1>
          <p className="text-xs text-slate-300 mt-1">Select your portal to continue</p>
        </div>

        {/* Clean Portal Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-white/10 backdrop-blur rounded-2xl mb-4">
          <button
            type="button"
            onClick={() => switchPortal('office')}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition ${
              isOffice ? 'bg-white text-slate-900 shadow' : 'text-white/80 hover:text-white'
            }`}
          >
            <Building2 className="h-4 w-4" />
            Exam Cell Office
          </button>
          <button
            type="button"
            onClick={() => switchPortal('faculty')}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition ${
              !isOffice ? 'bg-white text-emerald-900 shadow' : 'text-white/80 hover:text-white'
            }`}
          >
            <Smartphone className="h-4 w-4" />
            Faculty / HOD
          </button>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-7">
          <h2 className="text-lg font-bold text-slate-900">
            {isOffice ? 'Office Sign In' : 'Faculty & HOD Sign In'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            {isOffice
              ? 'Manage departments, HODs, seating & prints.'
              : 'HODs assign dept teachers · Teachers verify rooms.'}
          </p>

          {error && (
            <div className="mb-4 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`w-full inline-flex items-center justify-center gap-2 text-white text-sm font-bold py-2.5 rounded-xl transition ${
                isOffice
                  ? 'bg-indigo-600 hover:bg-indigo-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              } disabled:opacity-60`}
            >
              {submitting ? 'Signing in...' : isOffice ? 'Open Office Portal' : 'Open Faculty Portal'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {/* Quick Demo Buttons */}
          <div className="mt-5 pt-4 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Quick Demo
            </p>
            {isOffice ? (
              <button
                type="button"
                onClick={() => {
                  setEmail('admin@vjcet.ac.in');
                  setPassword('Admin@123');
                }}
                className="w-full text-xs font-semibold px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
              >
                Exam Cell Admin
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmail('jesline.it@vjcet.ac.in');
                    setPassword('Hod@123');
                  }}
                  className="text-xs font-semibold px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                >
                  IT HOD (Jesline Miss)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('anitha.it@vjcet.ac.in');
                    setPassword('Faculty@123');
                  }}
                  className="text-xs font-semibold px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  IT Teacher (Anitha)
                </button>
              </div>
            )}
          </div>

          <div className="mt-4 text-center">
            <Link
              to="/lookup"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <Search className="h-3.5 w-3.5" />
              Student Seat Finder
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
