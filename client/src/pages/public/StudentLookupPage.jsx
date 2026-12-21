import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Search,
  MapPin,
  Clock,
  CalendarDays,
  BookOpen,
  RotateCcw,
  KeyRound,
} from 'lucide-react';
import MiniSeatMap from '../../components/grid/MiniSeatMap';
import { apiRequest } from '../../api/client';

export default function StudentLookupPage() {
  const { sessionId: paramSessionId } = useParams();

  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(paramSessionId || '');
  const [sessionInfo, setSessionInfo] = useState(null);

  const [registerNo, setRegisterNo] = useState('');
  const [verifier, setVerifier] = useState('');
  const [result, setResult] = useState(null);

  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        if (paramSessionId) {
          const info = await apiRequest(`/public/sessions/${paramSessionId}/info`);
          setSessionInfo(info);
          setSessionId(info.id);
        } else {
          const list = await apiRequest('/public/sessions/active');
          setSessions(list);
          if (list[0]) {
            setSessionId(list[0].id);
            setSessionInfo(list[0]);
          }
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [paramSessionId]);

  async function handleLookup(e) {
    e.preventDefault();
    if (!sessionId) return;
    setError('');
    setSearching(true);
    try {
      const data = await apiRequest(`/public/sessions/${sessionId}/lookup`, {
        method: 'POST',
        body: { registerNo: registerNo.trim(), verifier: verifier.trim() },
      });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-100 py-8 px-4">
      <div className="max-w-md mx-auto">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg mb-3">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">ExamSeatX Seat Finder</h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Viswajyothi College of Engineering and Technology
          </p>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 shadow-xl">
            Loading exam session...
          </div>
        ) : result ? (
          /* Pass Card View */
          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
              <div className="bg-indigo-600 text-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
                      Exam Seat Pass
                    </p>
                    <h2 className="text-lg font-bold leading-tight mt-0.5">
                      {result.passCard.studentName}
                    </h2>
                    <p className="text-sm font-mono font-semibold text-indigo-100 mt-0.5">
                      {result.passCard.registerNo}
                    </p>
                  </div>
                  <div className="bg-white/15 backdrop-blur rounded-xl px-3 py-2 text-center">
                    <p className="text-[10px] uppercase text-indigo-100">Room</p>
                    <p className="text-xl font-extrabold leading-none mt-0.5">
                      {result.passCard.roomNumber}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-slate-400 font-medium flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-indigo-500" /> Location
                    </p>
                    <p className="font-bold text-slate-900 mt-1">{result.passCard.blockName}</p>
                    <p className="text-slate-600">
                      Floor {result.passCard.floor === 0 ? 'Ground' : result.passCard.floor}
                    </p>
                  </div>
                  <div className="bg-indigo-50 rounded-xl p-3 border border-indigo-100">
                    <p className="text-indigo-500 font-medium">Exact Seat</p>
                    <p className="font-extrabold text-indigo-900 text-base mt-0.5">
                      {result.passCard.seatLabel}
                    </p>
                    <p className="text-[11px] text-indigo-700">
                      Col {result.passCard.seatColumn} · Row {result.passCard.seatRow} · Pos {result.passCard.seatPosition}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-700 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <CalendarDays className="h-3.5 w-3.5" /> Date &amp; Slot
                    </span>
                    <span className="font-bold text-slate-900">
                      {result.passCard.examDate} · {result.passCard.slot}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <Clock className="h-3.5 w-3.5" /> Reporting Time
                    </span>
                    <span className="font-bold text-emerald-700">
                      {result.passCard.reportingTime} (Exam {result.passCard.startTime}–{result.passCard.endTime})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <BookOpen className="h-3.5 w-3.5" /> Paper
                    </span>
                    <span className="font-bold text-slate-900 text-right">
                      {result.passCard.subjectCode} · {result.passCard.subjectName}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <MiniSeatMap miniMap={result.miniMap} />

            <button
              onClick={() => {
                setResult(null);
                setError('');
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Look Up Another Seat
            </button>
          </div>
        ) : (
          /* Lookup Form View */
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6">
            {!sessionInfo ? (
              <div className="text-center py-6 space-y-2">
                <p className="text-sm font-bold text-slate-800">No Published Exam Session</p>
                <p className="text-xs text-slate-500">
                  {error || 'The Exam Cell has not published seating arrangements yet. Check back closer to reporting time.'}
                </p>
                <Link to="/login" className="inline-block mt-4 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                  ← Portal Sign In
                </Link>
              </div>
            ) : (
              <form onSubmit={handleLookup} className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                  <p className="font-bold text-slate-900">{sessionInfo.name}</p>
                  <p className="text-slate-500 mt-0.5">
                    {String(sessionInfo.exam_date).slice(0, 10)} · {sessionInfo.slot} · Report {String(sessionInfo.reporting_time).slice(0, 5)}
                  </p>
                </div>

                {!paramSessionId && sessions.length > 1 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Exam Session</label>
                    <select
                      value={sessionId}
                      onChange={(e) => {
                        setSessionId(e.target.value);
                        setSessionInfo(sessions.find((s) => s.id === e.target.value));
                      }}
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                    >
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {error && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-medium">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Register Number
                  </label>
                  <input
                    required
                    value={registerNo}
                    onChange={(e) => setRegisterNo(e.target.value)}
                    placeholder="e.g., VJC23CSE001"
                    className="w-full text-sm font-mono uppercase border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
                    <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                    {sessionInfo.lookup_verification_mode === 'DOB'
                      ? 'Date of Birth'
                      : 'Session Access Code'}
                  </label>
                  <input
                    type={sessionInfo.lookup_verification_mode === 'DOB' ? 'date' : 'text'}
                    required
                    value={verifier}
                    onChange={(e) => setVerifier(e.target.value)}
                    placeholder={sessionInfo.lookup_verification_mode === 'DOB' ? 'YYYY-MM-DD' : 'e.g., VJC2026'}
                    className="w-full text-sm font-mono border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={searching}
                  className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold py-3 rounded-xl shadow-sm transition"
                >
                  <Search className="h-4 w-4" />
                  {searching ? 'Finding Seat...' : 'Find My Seat'}
                </button>

                <div className="text-center pt-2">
                  <Link to="/login" className="text-xs font-medium text-slate-500 hover:text-indigo-600">
                    Admin / Faculty Portal Login →
                  </Link>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
