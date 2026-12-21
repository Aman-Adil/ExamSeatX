import { useEffect, useState } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

export default function Countdown({ deadlineAt, status }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (status === 'SUBMITTED') return undefined;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [status]);

  if (status === 'SUBMITTED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Submitted
      </span>
    );
  }

  const diffMs = new Date(deadlineAt).getTime() - now;
  const absMins = Math.floor(Math.abs(diffMs) / 60_000);
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;

  const formatted =
    days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  if (diffMs < 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
        <AlertTriangle className="h-3.5 w-3.5" />
        Overdue by {formatted}
      </span>
    );
  }

  const urgent = diffMs < 6 * 3600 * 1000;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${urgent ? 'text-amber-700' : 'text-slate-600'}`}>
      <Clock className="h-3.5 w-3.5" />
      Due in {formatted}
    </span>
  );
}
