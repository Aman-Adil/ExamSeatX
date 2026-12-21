import { Monitor } from 'lucide-react';

export default function MiniSeatMap({ miniMap }) {
  if (!miniMap) return null;
  const { numColumns, rowsPerCol, colRowCounts, benchCapacity, seats, roomNumber } = miniMap;

  const lookup = new Map();
  for (const s of seats) {
    lookup.set(`${s.colIndex}-${s.rowIndex}-${s.seatPos}`, s);
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
          Your Seat in {roomNumber}
        </p>
        <div className="flex items-center gap-3 text-[10px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600 inline-block" /> You
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 inline-block" /> Occupied
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-white inline-block" /> Empty
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[260px]">
          <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 border border-dashed border-slate-300 rounded-lg py-1 mb-3">
            <Monitor className="h-3 w-3" /> Front / Blackboard
          </div>

          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${numColumns}, minmax(72px, 1fr))` }}
          >
            {Array.from({ length: numColumns }, (_, c) => {
              const colRows = Number(colRowCounts?.[String(c)] ?? colRowCounts?.[c] ?? rowsPerCol);
              return (
              <div key={c} className="space-y-1.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 text-center">
                  C{c + 1}
                </p>
                {Array.from({ length: colRows }, (_, r) => (
                  <div
                    key={r}
                    className="grid gap-1 bg-slate-50 border border-slate-200 rounded-md p-1"
                    style={{ gridTemplateColumns: `repeat(${benchCapacity}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: benchCapacity }, (_, i) => {
                      const pos = i + 1;
                      const s = lookup.get(`${c}-${r}-${pos}`);
                      if (!s || s.status !== 'OK') {
                        return (
                          <div
                            key={pos}
                            className="h-6 rounded bg-rose-50 border border-dashed border-rose-300 text-[9px] text-rose-400 flex items-center justify-center"
                          >
                            ×
                          </div>
                        );
                      }
                      if (s.isTarget) {
                        return (
                          <div
                            key={pos}
                            className="h-6 rounded bg-indigo-600 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-indigo-300 ring-offset-1 shadow"
                          >
                            YOU
                          </div>
                        );
                      }
                      return (
                        <div
                          key={pos}
                          className={`h-6 rounded border ${
                            s.isOccupied
                              ? 'bg-slate-200 border-slate-300'
                              : 'bg-white border-slate-200'
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
