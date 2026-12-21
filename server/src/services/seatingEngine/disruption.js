import { buildAdjacencyGraph } from './adjacencyGraph.js';
import { computeScorecard } from './scorer.js';
import { buildSeatIndex, isHardValid, normalizeRegistrations, seatSoftCost } from './solver.js';

/**
 * Targeted Exam-Morning Disruption Re-allocation.
 * Pins every unaffected occupied seat so unaffected rooms are NEVER scrambled.
 * Moves only displaced candidates into free OK seats (same room -> other rooms -> overflow).
 */
export function reallocateDisruption({
  currentAssignments,
  rooms,
  registrations,
  disruption,
  config = {},
}) {
  const targetRoomId = disruption.targetRoomId;
  const blockedSeatIds = new Set();

  if (disruption.type === 'ROOM_OUT_OF_ORDER') {
    const targetRoom = rooms.find((r) => r.id === targetRoomId);
    if (targetRoom) {
      for (const s of targetRoom.seats || []) blockedSeatIds.add(s.id);
    }
  } else {
    for (const sid of disruption.affectedSeatIds || []) blockedSeatIds.add(sid);
  }

  const eligible = normalizeRegistrations(registrations);
  const regMap = new Map(eligible.map((r) => [r.id, r]));

  const usableRooms = rooms.filter((r) => {
    if (r.roomStatus === 'OUT_OF_ORDER') return false;
    if (disruption.type === 'ROOM_OUT_OF_ORDER' && r.id === targetRoomId) return false;
    return true;
  });

  const graph = buildAdjacencyGraph(usableRooms, config);
  const seatMeta = buildSeatIndex(usableRooms, blockedSeatIds);

  const assignmentsBySeat = new Map();
  const pinnedSeats = new Set();
  const displaced = []; // { reg, originalSeatId }
  const roomSubjectCounts = new Map();

  for (const a of currentAssignments) {
    const reg = regMap.get(a.registrationId);
    if (!reg) continue;

    if (blockedSeatIds.has(a.seatId) || !seatMeta.has(a.seatId)) {
      displaced.push({ reg, originalSeatId: a.seatId });
    } else {
      assignmentsBySeat.set(a.seatId, reg);
      pinnedSeats.add(a.seatId);
      const rId = seatMeta.get(a.seatId).room.id;
      roomSubjectCounts.set(`${rId}|${reg.groupKey}`, (roomSubjectCounts.get(`${rId}|${reg.groupKey}`) || 0) + 1);
    }
  }

  // Sort displaced candidates deterministically: special needs first, then registerNo
  displaced.sort((a, b) => {
    const aSpec = a.reg.specialNeeds !== 'NONE' ? 0 : 1;
    const bSpec = b.reg.specialNeeds !== 'NONE' ? 0 : 1;
    if (aSpec !== bSpec) return aSpec - bSpec;
    return a.reg.registerNo.localeCompare(b.reg.registerNo);
  });

  const freeSeats = Array.from(seatMeta.values())
    .filter((m) => !m.blocked && m.seat.status === 'OK' && !assignmentsBySeat.has(m.seat.id))
    .sort((a, b) => {
      // Same room first -> non-overflow active rooms -> overflow rooms -> room_number/row/col/pos
      const aSame = a.room.id === targetRoomId ? 0 : 1;
      const bSame = b.room.id === targetRoomId ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      if (a.room.isOverflow !== b.room.isOverflow) return a.room.isOverflow ? 1 : -1;
      return a.sortKey.localeCompare(b.sortKey);
    });

  const moves = [];
  const unassigned = [];

  for (const item of displaced) {
    const { reg, originalSeatId } = item;
    let best = null;
    let bestCost = Infinity;

    for (const m of freeSeats) {
      if (assignmentsBySeat.has(m.seat.id)) continue;
      if (!isHardValid(m.seat.id, reg.groupKey, assignmentsBySeat, graph, seatMeta)) continue;
      const c =
        seatSoftCost(m.seat.id, reg, assignmentsBySeat, graph, seatMeta, roomSubjectCounts, config) +
        (m.room.id === targetRoomId ? -20 : 0) +
        (m.room.isOverflow ? 15 : 0);
      if (c < bestCost) {
        bestCost = c;
        best = m;
      }
    }

    if (best) {
      assignmentsBySeat.set(best.seat.id, reg);
      const rId = best.room.id;
      roomSubjectCounts.set(`${rId}|${reg.groupKey}`, (roomSubjectCounts.get(`${rId}|${reg.groupKey}`) || 0) + 1);
      moves.push({
        registrationId: reg.id,
        registerNo: reg.registerNo,
        fromSeatId: originalSeatId,
        toSeatId: best.seat.id,
        toRoomId: best.room.id,
        toRoomNumber: best.room.roomNumber,
        toSeatLabel: best.seat.label,
      });
    } else {
      unassigned.push(reg);
    }
  }

  const movedFromMap = new Map(moves.map((m) => [m.registrationId, m.fromSeatId]));
  const assignments = [];
  for (const [seatId, reg] of assignmentsBySeat.entries()) {
    assignments.push({
      seatId,
      roomId: seatMeta.get(seatId).room.id,
      registrationId: reg.id,
      conflictGroupId: reg.conflictGroupId || null,
      effectiveGroupKey: reg.groupKey,
      isPinned: pinnedSeats.has(seatId),
      movedFromSeatId: movedFromMap.get(reg.id) || null,
    });
  }

  const scorecard = computeScorecard({
    assignmentsBySeat,
    seatMeta,
    rooms: usableRooms,
    registrations: eligible,
    graph,
    config,
  });

  return {
    assignments,
    moves,
    pinnedCount: pinnedSeats.size,
    displacedCount: displaced.length,
    unassigned,
    scorecard,
  };
}
