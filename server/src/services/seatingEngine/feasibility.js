/**
 * Pre-allocation mathematical feasibility check.
 * Warns BEFORE running the solver if capacity or conflict-group density is tight/infeasible,
 * and emits concrete actionable remedies.
 */
function maxIndependentInLine(lengths) {
  let total = 0;
  for (const len of lengths) {
    total += Math.ceil(len / 2);
  }
  return total;
}

function contiguousSegments(sortedPositions) {
  if (sortedPositions.length === 0) return [];
  const lengths = [];
  let run = 1;
  for (let i = 1; i < sortedPositions.length; i++) {
    if (sortedPositions[i] === sortedPositions[i - 1] + 1) {
      run += 1;
    } else {
      lengths.push(run);
      run = 1;
    }
  }
  lengths.push(run);
  return lengths;
}

export function checkFeasibility({ rooms, registrations, config = {} }) {
  const mode = config.adjacencyMode || 'HORIZONTAL_ONLY';
  const treatAisleAsAdjacent = Boolean(config.treatAisleAsAdjacent);
  const includeOverflow = Boolean(config.includeOverflow);

  const activeRooms = rooms.filter(
    (r) => r.roomStatus !== 'OUT_OF_ORDER' && (includeOverflow || !r.isOverflow)
  );
  const overflowRooms = rooms.filter((r) => r.roomStatus !== 'OUT_OF_ORDER' && r.isOverflow);

  const eligible = registrations.filter((r) => !r.isExcluded);
  const excludedCount = registrations.length - eligible.length;

  let totalUsableSeats = 0;
  let accessibleFrontSeats = 0;
  let cctvSeats = 0;
  let groupHorizontalBound = 0;
  let groupCrossBound = 0;

  for (const room of activeRooms) {
    const okSeats = (room.seats || []).filter((s) => s.status === 'OK');
    totalUsableSeats += okSeats.length;
    if (room.hasCctv) cctvSeats += okSeats.length;
    if (room.isAccessible && room.floor === 0) {
      accessibleFrontSeats += okSeats.filter((s) => s.rowIndex <= 1).length;
    }

    const cap = room.benchCapacity || 2;
    if (treatAisleAsAdjacent) {
      const byRow = new Map();
      for (const s of okSeats) {
        const x = s.colIndex * cap + (s.seatPos - 1);
        if (!byRow.has(s.rowIndex)) byRow.set(s.rowIndex, []);
        byRow.get(s.rowIndex).push(x);
      }
      for (const xs of byRow.values()) {
        xs.sort((a, b) => a - b);
        groupHorizontalBound += maxIndependentInLine(contiguousSegments(xs));
      }
    } else {
      const byBench = new Map();
      for (const s of okSeats) {
        const key = `${s.colIndex}-${s.rowIndex}`;
        if (!byBench.has(key)) byBench.set(key, []);
        byBench.get(key).push(s.seatPos);
      }
      for (const positions of byBench.values()) {
        positions.sort((a, b) => a - b);
        groupHorizontalBound += maxIndependentInLine(contiguousSegments(positions));
      }
    }

    // Approximate checkerboard upper bound for CROSS / EIGHT_NEIGHBOR modes
    groupCrossBound += Math.ceil(okSeats.length * (mode === 'EIGHT_NEIGHBOR' ? 0.35 : 0.5));
  }

  const groupUpperBound =
    mode === 'HORIZONTAL_ONLY'
      ? groupHorizontalBound
      : Math.min(groupHorizontalBound, groupCrossBound);

  // Count per effective conflict group
  const groupCounts = new Map();
  let specialNeedsCount = 0;
  for (const r of eligible) {
    const key = r.groupKey || r.conflictGroupId || `SUBJ:${r.subjectId}`;
    const label = r.groupLabel || r.conflictGroupName || r.subjectShortName || r.subjectCode || key;
    if (!groupCounts.has(key)) {
      groupCounts.set(key, { groupKey: key, label, colorHex: r.colorHex || '#6366F1', count: 0 });
    }
    groupCounts.get(key).count += 1;
    if (r.specialNeeds === 'MOBILITY' || r.specialNeeds === 'SCRIBE') specialNeedsCount += 1;
  }

  const groups = Array.from(groupCounts.values()).sort((a, b) => b.count - a.count || a.groupKey.localeCompare(b.groupKey));

  const warnings = [];
  const remedies = [];

  if (totalUsableSeats < eligible.length) {
    const deficit = eligible.length - totalUsableSeats;
    warnings.push({
      severity: 'CRITICAL',
      code: 'INSUFFICIENT_SEATS',
      message: `Usable seats (${totalUsableSeats}) are fewer than eligible candidates (${eligible.length}). Deficit: ${deficit} seats.`,
    });
    if (overflowRooms.length > 0 && !includeOverflow) {
      const ovCap = overflowRooms.reduce((s, r) => s + (r.seats || []).filter((x) => x.status === 'OK').length, 0);
      remedies.push(`Enable ${overflowRooms.length} overflow room(s) (+${ovCap} seats).`);
    } else {
      remedies.push(`Add additional exam rooms to cover at least ${deficit} seats.`);
    }
  }

  for (const g of groups) {
    if (g.count > groupUpperBound) {
      warnings.push({
        severity: 'CRITICAL',
        code: 'GROUP_DENSITY_EXCEEDED',
        groupKey: g.groupKey,
        message: `Conflict Group "${g.label}" has ${g.count} candidates, exceeding the safe ${mode} limit of ${groupUpperBound} seats.`,
      });
      if (mode !== 'HORIZONTAL_ONLY') {
        remedies.push(`Relax adjacency rule from ${mode} to HORIZONTAL_ONLY.`);
      }
      if (treatAisleAsAdjacent) {
        remedies.push('Disable "Treat Aisle Seats as Adjacent" to allow inter-column placement.');
      }
      if (overflowRooms.length > 0 && !includeOverflow) {
        remedies.push('Include overflow rooms to reduce Conflict Group density.');
      }
    } else if (g.count > groupUpperBound * 0.85) {
      warnings.push({
        severity: 'WARNING',
        code: 'GROUP_DENSITY_TIGHT',
        groupKey: g.groupKey,
        message: `Conflict Group "${g.label}" (${g.count}/${groupUpperBound}) is tightly packed. Some soft diagonal/vertical overlaps may occur.`,
      });
      remedies.push('Consider enabling buffer spacing or adding an overflow room for cleaner separation.');
    }
  }

  if (specialNeedsCount > accessibleFrontSeats) {
    warnings.push({
      severity: 'WARNING',
      code: 'ACCESSIBLE_SEATS_LOW',
      message: `${specialNeedsCount} MOBILITY/SCRIBE candidate(s) exceed ${accessibleFrontSeats} ground-floor accessible front-row seats (rows 1–2).`,
    });
    remedies.push('Assign additional ground-floor accessible rooms or expand front-row eligibility.');
  }

  const cctvRequiredRooms = activeRooms.filter((r) => r.requireCctv);
  if (cctvRequiredRooms.length > 0 && cctvSeats < eligible.length && config.prioritizeCctv) {
    warnings.push({
      severity: 'INFO',
      code: 'PARTIAL_CCTV_COVERAGE',
      message: `${cctvSeats} of ${totalUsableSeats} usable seats are in CCTV-enabled rooms (${Math.round((cctvSeats / Math.max(totalUsableSeats, 1)) * 100)}%).`,
    });
  }

  const hasCritical = warnings.some((w) => w.severity === 'CRITICAL');

  return {
    feasible: !hasCritical,
    stats: {
      eligibleCandidates: eligible.length,
      excludedCandidates: excludedCount,
      activeRooms: activeRooms.length,
      overflowRoomsAvailable: overflowRooms.length,
      usableSeats: totalUsableSeats,
      seatSurplus: totalUsableSeats - eligible.length,
      groupUpperBound,
      accessibleFrontSeats,
      specialNeedsCount,
      cctvSeats,
      adjacencyMode: mode,
      treatAisleAsAdjacent,
    },
    groups,
    warnings,
    remedies: [...new Set(remedies)],
  };
}
