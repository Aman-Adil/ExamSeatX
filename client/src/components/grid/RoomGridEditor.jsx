import { useMemo } from 'react';
import { Monitor, CheckCircle2, Wrench, Ban, Minus, Plus } from 'lucide-react';

const NEXT_STATUS = {
  OK: 'BROKEN',
  BROKEN: 'MISSING',
  MISSING: 'OK',
};

const SEAT_CLASSES = {
  OK: 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100',
  BROKEN: 'bg-amber-50 border-amber-400 text-amber-800 hover:bg-amber-100',
  MISSING: 'bg-rose-50 border-rose-300 text-rose-700 line-through hover:bg-rose-100',
};

export function normalizeColRowCounts(numColumns, rowsPerCol, colRowCounts) {
  const out = {};
  for (let c = 0; c < numColumns; c++) {
    const val = colRowCounts?.[String(c)] ?? colRowCounts?.[c] ?? rowsPerCol ?? 5;
    out[String(c)] = Math.min(20, Math.max(1, Number(val)));
  }
  return out;
}

export function generateDefaultSeats(numColumns, rowsPerCol, benchCapacity = 2, existingSeats = [], colRowCounts = null) {
  const existingMap = new Map(
    existingSeats.map((s) => [`${s.colIndex}-${s.rowIndex}-${s.seatPos}`, s.status])
  );
  const counts = normalizeColRowCounts(numColumns, rowsPerCol, colRowCounts);
  const seats = [];
  for (let c = 0; c < numColumns; c++) {
    const colRows = counts[String(c)];
    for (let r = 0; r < colRows; r++) {
      for (let p = 1; p <= benchCapacity; p++) {
        seats.push({
          colIndex: c,
          rowIndex: r,
          seatPos: p,
          label: `C${c + 1}-R${r + 1}-S${p}`,
          status: existingMap.get(`${c}-${r}-${p}`) || 'OK',
        });
      }
    }
  }
  return seats;
}

export default function RoomGridEditor({
  numColumns,
  rowsPerCol,
  colRowCounts = null,
  benchCapacity = 2,
  seats,
  onChangeLayout,
  onChangeSeats,
  readOnly = false,
  allowDimensionEdit = true,
}) {
  const countsByCol = useMemo(
    () => normalizeColRowCounts(numColumns, rowsPerCol, colRowCounts),
    [numColumns, rowsPerCol, colRowCounts]
  );

  const seatMap = useMemo(() => {
    const map = new Map();
    for (const s of seats) {
      map.set(`${s.colIndex}-${s.rowIndex}-${s.seatPos}`, s);
    }
    return map;
  }, [seats]);

  const counts = useMemo(() => {
    let ok = 0;
    let broken = 0;
    let missing = 0;
    let total = 0;
    for (let c = 0; c < numColumns; c++) {
      const colRows = countsByCol[String(c)];
      for (let r = 0; r < colRows; r++) {
        for (let p = 1; p <= benchCapacity; p++) {
          total += 1;
          const st = seatMap.get(`${c}-${r}-${p}`)?.status || 'OK';
          if (st === 'OK') ok += 1;
          else if (st === 'BROKEN') broken += 1;
          else missing += 1;
        }
      }
    }
    return { ok, broken, missing, total };
  }, [numColumns, countsByCol, benchCapacity, seatMap]);

  function emitLayout(nextCols, nextColRowCounts, nextCap) {
    const maxRows = Math.max(...Object.values(nextColRowCounts));
    const nextSeats = generateDefaultSeats(nextCols, maxRows, nextCap, seats, nextColRowCounts);
    onChangeLayout?.({
      numColumns: nextCols,
      rowsPerCol: maxRows,
      colRowCounts: nextColRowCounts,
      benchCapacity: nextCap,
    });
    onChangeSeats?.(nextSeats);
  }

  function handleColsChange(nextCols) {
    const nextMap = normalizeColRowCounts(nextCols, rowsPerCol, countsByCol);
    emitLayout(nextCols, nextMap, benchCapacity);
  }

  function handleAllRowsChange(nextRows) {
    const nextMap = {};
    for (let c = 0; c < numColumns; c++) nextMap[String(c)] = nextRows;
    emitLayout(numColumns, nextMap, benchCapacity);
  }

  function adjustColRows(colIdx, delta) {
    const curr = countsByCol[String(colIdx)];
    const next = Math.min(20, Math.max(1, curr + delta));
    if (next === curr) return;
    emitLayout(numColumns, { ...countsByCol, [String(colIdx)]: next }, benchCapacity);
  }

  function toggleSeat(colIndex, rowIndex, seatPos) {
    if (readOnly) return;
    const key = `${colIndex}-${rowIndex}-${seatPos}`;
    const curr = seatMap.get(key)?.status || 'OK';
    const next = NEXT_STATUS[curr];
    const nextSeats = generateDefaultSeats(numColumns, rowsPerCol, benchCapacity, seats, countsByCol).map((s) =>
      s.colIndex === colIndex && s.rowIndex === rowIndex && s.seatPos === seatPos
        ? { ...s, status: next }
        : s
    );
    onChangeSeats?.(nextSeats);
  }

  function toggleBench(colIndex, rowIndex) {
    if (readOnly) return;
    const statuses = [];
    for (let p = 1; p <= benchCapacity; p++) {
      statuses.push(seatMap.get(`${colIndex}-${rowIndex}-${p}`)?.status || 'OK');
    }
    const allOk = statuses.every((st) => st === 'OK');
    const allBroken = statuses.every((st) => st === 'BROKEN');
    const target = allOk ? 'BROKEN' : allBroken ? 'MISSING' : 'OK';

    const nextSeats = generateDefaultSeats(numColumns, rowsPerCol, benchCapacity, seats, countsByCol).map((s) =>
      s.colIndex === colIndex && s.rowIndex === rowIndex ? { ...s, status: target } : s
    );
    onChangeSeats?.(nextSeats);
  }

  return (
    <div className="space-y-3">
      {/* Dimension controls */}
      {!readOnly && allowDimensionEdit && (
        <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Columns</label>
            <select
              value={numColumns}
              onChange={(e) => handleColsChange(Number(e.target.value))}
              className="w-full text-sm font-medium bg-white border border-slate-300 rounded-lg px-2 py-1.5"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n} {n === 1 ? 'Col' : 'Cols'}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Default Rows</label>
            <select
              value={rowsPerCol}
              onChange={(e) => handleAllRowsChange(Number(e.target.value))}
              className="w-full text-sm font-medium bg-white border border-slate-300 rounded-lg px-2 py-1.5"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n} Rows</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Per Bench</label>
            <select
              value={benchCapacity}
              onChange={(e) => emitLayout(numColumns, countsByCol, Number(e.target.value))}
              className="w-full text-sm font-medium bg-white border border-slate-300 rounded-lg px-2 py-1.5"
            >
              <option value={2}>2-Seater</option>
              <option value={3}>3-Seater</option>
            </select>
          </div>
        </div>
      )}

      {/* Legend & live counters */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> OK: <strong>{counts.ok}</strong>
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-amber-700">
            <Wrench className="h-3.5 w-3.5" /> Broken: <strong>{counts.broken}</strong>
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-rose-700">
            <Ban className="h-3.5 w-3.5" /> Missing: <strong>{counts.missing}</strong>
          </span>
        </div>
        {!readOnly && (
          <span className="text-[11px] text-slate-500">
            Use <strong>− / +</strong> per column for unequal rows
          </span>
        )}
      </div>

      {/* Room front indicator + grid */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 overflow-x-auto">
        <div className="min-w-[280px]">
          <div className="flex items-center justify-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 bg-slate-100 border border-dashed border-slate-300 rounded-lg py-1.5 mb-3">
            <Monitor className="h-3 w-3" /> Front / Blackboard
          </div>

          <div
            className="grid gap-3 items-start"
            style={{ gridTemplateColumns: `repeat(${numColumns}, minmax(126px, 1fr))` }}
          >
            {Array.from({ length: numColumns }, (_, c) => {
              const colRows = countsByCol[String(c)];
              return (
                <div key={c} className="space-y-2">
                  <div className="flex items-center justify-between gap-1 bg-slate-100 rounded-lg px-2 py-1">
                    <span className="text-[10px] font-bold text-slate-600 uppercase">Col {c + 1}</span>
                    {!readOnly && allowDimensionEdit ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => adjustColRows(c, -1)}
                          className="h-5 w-5 rounded bg-white border border-slate-300 flex items-center justify-center hover:bg-rose-50"
                          title="Remove row from this column"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="text-[10px] font-bold text-slate-800 w-4 text-center">{colRows}</span>
                        <button
                          type="button"
                          onClick={() => adjustColRows(c, 1)}
                          className="h-5 w-5 rounded bg-white border border-slate-300 flex items-center justify-center hover:bg-emerald-50"
                          title="Add row to this column"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-500">{colRows}r</span>
                    )}
                  </div>

                  {Array.from({ length: colRows }, (_, r) => (
                    <div
                      key={r}
                      className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1"
                    >
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => toggleBench(c, r)}
                        className={`w-6 shrink-0 text-[10px] font-bold rounded py-1.5 text-center ${
                          readOnly
                            ? 'text-slate-400 cursor-default'
                            : 'text-slate-600 bg-white border border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                        }`}
                      >
                        R{r + 1}
                      </button>
                      <div
                        className="flex-1 grid gap-1"
                        style={{ gridTemplateColumns: `repeat(${benchCapacity}, minmax(0, 1fr))` }}
                      >
                        {Array.from({ length: benchCapacity }, (_, i) => {
                          const pos = i + 1;
                          const status = seatMap.get(`${c}-${r}-${pos}`)?.status || 'OK';
                          return (
                            <button
                              key={pos}
                              type="button"
                              disabled={readOnly}
                              onClick={() => toggleSeat(c, r, pos)}
                              className={`h-8 rounded-md border text-[10px] font-bold flex items-center justify-center transition select-none ${SEAT_CLASSES[status]} ${
                                readOnly ? 'cursor-default' : 'cursor-pointer active:scale-95'
                              }`}
                            >
                              {status === 'OK' ? `S${pos}` : status === 'BROKEN' ? 'B' : '×'}
                            </button>
                          );
                        })}
                      </div>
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
