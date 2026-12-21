/**
 * Computes reproducible scorecard metrics for any allocation state.
 */
export function computeScorecard({ assignmentsBySeat, seatMeta, rooms, registrations, graph, config = {} }) {
  const eligible = registrations.filter((r) => !r.isExcluded);
  const eligibleMap = new Map(eligible.map((r) => [r.id, r]));

  const usableSeats = Array.from(seatMeta.values()).filter((m) => !m.blocked && m.seat.status === 'OK').length;
  const assignedEntries = Array.from(assignmentsBySeat.entries()); // [seatId, reg]
  const assignedCount = assignedEntries.length;

  let hardViolations = 0;
  let horizontalViolations = 0;
  let frontBackConflicts = 0;
  let diagonalConflicts = 0;
  let cctvAssigned = 0;
  let specialTotal = 0;
  let specialCompliant = 0;

  // Track unique undirected pairs so each conflict is counted once
  const seenHard = new Set();
  const seenSoft = new Set();

  const roomStatsMap = new Map();
  for (const room of rooms) {
    const okCount = (room.seats || []).filter((s) => s.status === 'OK' && !seatMeta.get(s.id)?.blocked).length;
    roomStatsMap.set(room.id, {
      roomId: room.id,
      roomNumber: room.roomNumber,
      blockCode: room.blockCode,
      usableSeats: okCount,
      assigned: 0,
      hasCctv: room.hasCctv,
      isAccessible: room.isAccessible,
      floor: room.floor,
      subjects: {},
    });
  }

  for (const [seatId, reg] of assignedEntries) {
    const meta = seatMeta.get(seatId);
    if (!meta) continue;
    const room = meta.room;

    if (meta.blocked || meta.seat.status !== 'OK') hardViolations += 1;
    if (room.hasCctv) cctvAssigned += 1;

    if (reg.specialNeeds === 'MOBILITY' || reg.specialNeeds === 'SCRIBE') {
      specialTotal += 1;
      if (room.isAccessible && room.floor === 0 && meta.seat.rowIndex <= 1) {
        specialCompliant += 1;
      }
    }

    const rStat = roomStatsMap.get(room.id);
    if (rStat) {
      rStat.assigned += 1;
      const sKey = reg.subjectCode || reg.subjectId;
      rStat.subjects[sKey] = (rStat.subjects[sKey] || 0) + 1;
    }

    // Hard neighbor conflicts
    const hNeighbors = graph.hardEdges.get(seatId);
    if (hNeighbors) {
      for (const nId of hNeighbors) {
        const pairKey = seatId < nId ? `${seatId}|${nId}` : `${nId}|${seatId}`;
        if (seenHard.has(pairKey)) continue;
        const other = assignmentsBySeat.get(nId);
        if (other && other.groupKey === reg.groupKey) {
          seenHard.add(pairKey);
          hardViolations += 1;
          horizontalViolations += 1;
        }
      }
    }

    // Soft neighbor conflicts
    const sNeighbors = graph.softEdges.get(seatId);
    if (sNeighbors) {
      for (const { neighborId, type } of sNeighbors) {
        const pairKey = seatId < neighborId ? `${seatId}|${neighborId}` : `${neighborId}|${seatId}`;
        if (seenSoft.has(pairKey)) continue;
        const other = assignmentsBySeat.get(neighborId);
        if (other && other.groupKey === reg.groupKey) {
          seenSoft.add(pairKey);
          if (type === 'VERTICAL') frontBackConflicts += 1;
          else if (type === 'DIAGONAL') diagonalConflicts += 1;
          else if (type === 'HORIZONTAL_INTER') horizontalViolations += 1;
        }
      }
    }
  }

  // Soft Score: 100 base minus weighted penalties, clamped >= 0
  const penalty =
    diagonalConflicts * 2 +
    frontBackConflicts * 3 +
    (config.treatAisleAsAdjacent ? 0 : horizontalViolations * 1.5) +
    (specialTotal - specialCompliant) * 8 +
    hardViolations * 50;
  const softScore = Number(Math.max(0, 100 - (penalty / Math.max(assignedCount, 1)) * 15).toFixed(2));

  const utilizationPct = usableSeats > 0 ? Number(((assignedCount / usableSeats) * 100).toFixed(2)) : 0;
  const cctvCoveragePct = assignedCount > 0 ? Number(((cctvAssigned / assignedCount) * 100).toFixed(2)) : 100;
  const accessibilityPct = specialTotal > 0 ? Number(((specialCompliant / specialTotal) * 100).toFixed(2)) : 100;

  // Duplicate check safeguard
  const seenRegs = new Set();
  for (const [, reg] of assignedEntries) {
    if (seenRegs.has(reg.id) || !eligibleMap.has(reg.id)) hardViolations += 1;
    seenRegs.add(reg.id);
  }

  const roomBreakdown = Array.from(roomStatsMap.values()).map((r) => ({
    ...r,
    utilizationPct: r.usableSeats > 0 ? Number(((r.assigned / r.usableSeats) * 100).toFixed(1)) : 0,
  }));

  return {
    totalCandidates: eligible.length,
    assignedCandidates: assignedCount,
    unassignedCandidates: eligible.length - assignedCount,
    usableSeats,
    utilizationPct,
    hardViolations,
    softScore,
    horizontalViolations,
    diagonalConflicts,
    frontBackConflicts,
    cctvCoveragePct,
    accessibilityPct,
    specialTotal,
    specialCompliant,
    roomBreakdown,
  };
}
