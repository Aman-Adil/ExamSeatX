import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { apiRequest } from '../../api/client';

export default function CopyReminderButton({ assignmentId, onCopied }) {
  const [state, setState] = useState('idle'); // idle | loading | copied

  async function handleCopy() {
    setState('loading');
    try {
      const { reminderText } = await apiRequest(`/admin/assignments/${assignmentId}/remind`, {
        method: 'POST',
      });
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reminderText);
      } else {
        window.prompt('Copy this reminder text:', reminderText);
      }
      setState('copied');
      onCopied?.();
      setTimeout(() => setState('idle'), 2200);
    } catch {
      setState('idle');
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      disabled={state === 'loading'}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
        state === 'copied'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200'
      }`}
    >
      {state === 'copied' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {state === 'copied' ? 'Copied!' : state === 'loading' ? '...' : 'Remind'}
    </button>
  );
}
