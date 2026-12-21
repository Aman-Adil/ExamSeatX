import { buildAdjacencyGraph } from './adjacencyGraph.js';
import { computeScorecard } from './scorer.js';

/**
 * VJCET / KTU Column-Order Seating Algorithm:
 * - Benches are 2-seaters (seatPos 1 = Left end, seatPos 2 = Right end).
 * - Each lane (room, colIndex, seatPos) seats students of the SAME class/subject
 *   front-to-back (Row 1 -> Row 2 -> Row 3...), sorted strictly by Exam Register Number ASC.
 * - Opposite end of the same bench always holds a DIFFERENT subject & DIFFERENT Conflict Group
 *   (so e.g. DSD and LSD never share a bench).
 */
export function solveKtuColumnSeating({ rooms, registrations, config = {}, seedKey = 'ktu-col' }) {
  const includeOverflow = Boolean(config.includeOverflow);
  const activeRooms = rooms
    .filter((r) => r.roomStatus !== 'OUT_OF_ORDER' && (includeOverflow || !r.isOverflow))
    .slice()
    .sort((a, b) => {
      if (config.prioritizeCctv && a.hasCctv !== b.hasCctv) return a.hasCctv ? -1 : 1;
      if (a.isAccessible !== b.isAccessible) return a.isAccessible ? -1 : 1;
      if (a.floor !== b.floor) return a.floor - b.floor;
      return a.roomNumber.localeCompare(b.roomNumber);
    });

  const graph = buildAdjacencyGraph(activeRooms, { ...config, adjacencyMode: 'HORIZONTAL_ONLY' });
  const seatMeta = buildSeatIndex(activeRooms);
  const eligible = normalizeRegistrations(registrations);

  // Build ordered class queues (grouped by groupKey + branch/subject), sorted strictly by registerNo ASC
  const queueMap = new Map();
  for (const reg of eligible) {
    const qKey = reg.groupKey;
    if (!queueMap.has(qKey)) queueMap.set(qKey, []);
    queueMap.get(qKey).push(reg);
  }
  for (const list of queueMap.values()) {
    list.sort((a, b) => a.registerNo.localeCompare(b.registerNo));
  }

  const pickNextGroup = (excludeGroupKey = null) => {
    let bestKey = null;
    let bestLen = 0;
    for (const [k, list] of queueMap.entries()) {
      if (list.length === 0) continue;
      if (excludeGroupKey && k === excludeGroupKey) continue;
      if (list.length > bestLen || (list.length === bestLen && k < bestKey)) {
        bestLen = list.length;
        bestKey = k;
      }
    }
    return bestKey;
  };

  const assignmentsBySeat = new Map();
  const placedRegIds = new Set();

  // Optional Phase A: Put MOBILITY / SCRIBE students in accessible ground-floor front rows
  const accessibleFront = Array.from(seatMeta.values())
    .filter((m) => !m.blocked && m.seat.status === 'OK' && m.room.isAccessible && m.room.floor === 0 && m.seat.rowIndex <= 1)
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const specialRegs = eligible
    .filter((r) => r.specialNeeds === 'MOBILITY' || r.specialNeeds === 'SCRIBE')
    .sort((a, b) => a.registerNo.localeCompare(b.registerNo));

  for (const reg of specialRegs) {
    const seatM = accessibleFront.find(
      (m) => !assignmentsBySeat.has(m.seat.id) && isHardValid(m.seat.id, reg.groupKey, assignmentsBySeat, graph, seatMeta)
    );
    if (seatM) {
      assignmentsBySeat.set(seatM.seat.id, reg);
      placedRegIds.add(reg.id);
      const q = queueMap.get(reg.groupKey);
      const idx = q.findIndex((x) => x.id === reg.id);
      if (idx >= 0) q.splice(idx, 1);
    }
  }

  // Phase B: Fill every room column-by-column, pairing LEFT lane (pos 1) with a different RIGHT lane (pos 2)
  for (const room of activeRooms) {
    const cols = room.numColumns || 3;
    const cap = room.benchCapacity || 2;
    for (let c = 0; c < cols; c++) {
      // Collect lanes in this column: seatPos = 1 (left), 2 (right), ...
      const laneGroups = new Map(); // seatPos -> chosen groupKey
      for (let p = 1; p <= cap; p++) {
        const laneSeats = (room.seats || [])
          .filter((s) => s.colIndex === c && s.seatPos === p && s.status === 'OK' && !seatMeta.get(s.id)?.blocked && !assignmentsBySeat.has(s.id))
          .sort((a, b) => a.rowIndex - b.rowIndex);
        if (laneSeats.length === 0) continue;

        const prevPosGroup = p > 1 ? laneGroups.get(p - 1) : null;
        let gKey = pickNextGroup(prevPosGroup);
        if (!gKey) gKey = pickNextGroup(null); // fallback if only one group remains anywhere
        if (!gKey) continue;

        // Avoid placing same group opposite an already-seated special-needs student in this lane
        const queue = queueMap.get(gKey);
        laneGroups.set(p, gKey);

        for (const s of laneSeats) {
          if (queue.length === 0) break;
          if (isHardValid(s.id, gKey, assignmentsBySeat, graph, seatMeta)) {
            const reg = queue.shift();
            assignmentsBySeat.set(s.id, reg);
            placedRegIds.add(reg.id);
          }
        }
      }
    }
  }

  // Phase C: Place any leftover students into remaining empty hard-valid seats (preserving registerNo order)
  const leftovers = [];
  for (const list of queueMap.values()) leftovers.push(...list);
  leftovers.sort((a, b) => a.registerNo.localeCompare(b.registerNo));

  const emptySeats = Array.from(seatMeta.values())
    .filter((m) => !m.blocked && m.seat.status === 'OK' && !assignmentsBySeat.has(m.seat.id))
    .sort((a, b) => {
      if (a.room.roomNumber !== b.room.roomNumber) return a.room.roomNumber.localeCompare(b.room.roomNumber);
      if (a.seat.colIndex !== b.seat.colIndex) return a.seat.colIndex - b.seat.colIndex;
      if (a.seat.seatPos !== b.seat.seatPos) return a.seat.seatPos - b.seat.seatPos;
      return a.seat.rowIndex - b.seat.rowIndex;
    });

  const unassigned = [];
  for (const reg of leftovers) {
    const slot = emptySeats.find(
      (m) => !assignmentsBySeat.has(m.seat.id) && isHardValid(m.seat.id, reg.groupKey, assignmentsBySeat, graph, seatMeta)
    );
    if (slot) {
      assignmentsBySeat.set(slot.seat.id, reg);
      placedRegIds.add(reg.id);
    } else {
      unassigned.push(reg);
    }
  }

  const assignments = [];
  for (const [seatId, reg] of assignmentsBySeat.entries()) {
    const meta = seatMeta.get(seatId);
    assignments.push({
      seatId,
      roomId: meta.room.id,
      registrationId: reg.id,
      conflictGroupId: reg.conflictGroupId || null,
      effectiveGroupKey: reg.groupKey,
      isPinned: false,
      movedFromSeatId: null,
    });
  }

  const scorecard = computeScorecard({
    assignmentsBySeat,
    seatMeta,
    rooms: activeRooms,
    registrations: eligible,
    graph,
    config,
  });

  return { seedKey, assignments, unassigned, scorecard };
}

const WEIGHTS = {
  VERTICAL: 14,
  DIAGONAL: 8,
  HORIZONTAL_INTER: 18,
  BUFFER_ADJ: 5,
  NO_CCTV: 10,
  ROOM_BALANCE: 2.2,
  NOT_ACCESSIBLE: 40,
};

export function normalizeRegistrations(registrations) {
  return registrations
    .filter((r) => !r.isExcluded)
    .map((r) => ({
      ...r,
      groupKey: r.groupKey || r.conflictGroupId || `SUBJ:${r.subjectId}`,
    }));
}

export function buildSeatIndex(rooms, blockedSeatIds = new Set()) {
  const seatMeta = new Map();
  for (const room of rooms) {
    if (room.roomStatus === 'OUT_OF_ORDER') continue;
    for (const seat of room.seats || []) {
      const blocked = blockedSeatIds.has(seat.id) || seat.status !== 'OK';
      seatMeta.set(seat.id, {
        seat,
        room,
        blocked,
        sortKey: `${room.roomNumber}|${String(seat.rowIndex).padStart(3, '0')}|${String(seat.colIndex).padStart(3, '0')}|${seat.seatPos}`,
      });
    }
  }
  return seatMeta;
}

export function isHardValid(seatId, groupKey, assignmentsBySeat, graph, seatMeta) {
  const meta = seatMeta.get(seatId);
  if (!meta || meta.blocked || meta.seat.status !== 'OK') return false;
  const hNeighbors = graph.hardEdges.get(seatId);
  if (!hNeighbors) return true;
  for (const nId of hNeighbors) {
    const occupant = assignmentsBySeat.get(nId);
    if (occupant && occupant.groupKey === groupKey) return false;
  }
  return true;
}

export function seatSoftCost(seatId, reg, assignmentsBySeat, graph, seatMeta, roomSubjectCounts, config) {
  const meta = seatMeta.get(seatId);
  let cost = 0;

  const sNeighbors = graph.softEdges.get(seatId);
  if (sNeighbors) {
    for (const { neighborId, type } of sNeighbors) {
      const occupant = assignmentsBySeat.get(neighborId);
      if (occupant && occupant.groupKey === reg.groupKey) {
        cost += WEIGHTS[type] || 6;
      }
    }
  }

  if (config.bufferSpacing) {
    const adj = graph.allNeighbors.get(seatId);
    if (adj) {
      for (const nId of adj) {
        if (assignmentsBySeat.has(nId)) cost += WEIGHTS.BUFFER_ADJ;
      }
    }
  }

  if (config.prioritizeCctv && !meta.room.hasCctv) {
    cost += WEIGHTS.NO_CCTV;
  }

  if (reg.specialNeeds === 'MOBILITY' || reg.specialNeeds === 'SCRIBE') {
    if (!(meta.room.isAccessible && meta.room.floor === 0 && meta.seat.rowIndex <= 1)) {
      cost += WEIGHTS.NOT_ACCESSIBLE;
    }
  }

  const roomKey = `${meta.room.id}|${reg.groupKey}`;
  cost += (roomSubjectCounts.get(roomKey) || 0) * WEIGHTS.ROOM_BALANCE;

  cost += meta.seat.rowIndex * 0.05;
  return cost;
}

function swapMaintainsHardValidity(seatA, seatB, assignmentsBySeat, graph, seatMeta) {
  const regA = assignmentsBySeat.get(seatA);
  const regB = assignmentsBySeat.get(seatB);
  if (!regA || !regB || regA.groupKey === regB.groupKey) return false;

  assignmentsBySeat.delete(seatA);
  assignmentsBySeat.delete(seatB);
  const ok =
    isHardValid(seatA, regB.groupKey, assignmentsBySeat, graph, seatMeta) &&
    isHardValid(seatB, regA.groupKey, assignmentsBySeat, graph, seatMeta);
  assignmentsBySeat.set(seatA, regA);
  assignmentsBySeat.set(seatB, regB);
  return ok;
}

function pairLocalSoftPenalty(seatId, reg, assignmentsBySeat, graph) {
  let p = 0;
  const sNeighbors = graph.softEdges.get(seatId);
  if (!sNeighbors) return p;
  for (const { neighborId, type } of sNeighbors) {
    const occ = assignmentsBySeat.get(neighborId);
    if (occ && occ.groupKey === reg.groupKey) p += WEIGHTS[type] || 6;
  }
  return p;
}

/**
 * Main deterministic seating allocation solver.
 * When config.seatingStyle === 'KTU_COLUMN_ORDER', seats same class/subject front-to-back
 * by register number with a different subject/class on the opposite end of each 2-seater bench.
 */
export function solveSeating({ rooms, registrations, config = {}, seedKey = 'default' }) {
  if (config.seatingStyle === 'KTU_COLUMN_ORDER') {
    return solveKtuColumnSeating({ rooms, registrations, config, seedKey });
  }

  const includeOverflow = Boolean(config.includeOverflow);
  const maxIterations = Number(config.maxOptimizationIterations ?? 350);

  const activeRooms = rooms
    .filter((r) => r.roomStatus !== 'OUT_OF_ORDER' && (includeOverflow || !r.isOverflow))
    .slice()
    .sort((a, b) => {
      if (config.prioritizeCctv && a.hasCctv !== b.hasCctv) return a.hasCctv ? -1 : 1;
      if (a.isAccessible !== b.isAccessible) return a.isAccessible ? -1 : 1;
      if (a.floor !== b.floor) return a.floor - b.floor;
      return a.roomNumber.localeCompare(b.roomNumber);
    });

  const graph = buildAdjacencyGraph(activeRooms, config);
  const seatMeta = buildSeatIndex(activeRooms);
  const eligible = normalizeRegistrations(registrations);

  const assignmentsBySeat = new Map();
  const roomSubjectCounts = new Map();
  const unassigned = [];

  const incRoomCount = (roomId, groupKey, delta = 1) => {
    const k = `${roomId}|${groupKey}`;
    roomSubjectCounts.set(k, (roomSubjectCounts.get(k) || 0) + delta);
  };

  const buckets = new Map();
  for (const reg of eligible) {
    if (!buckets.has(reg.groupKey)) buckets.set(reg.groupKey, []);
    buckets.get(reg.groupKey).push(reg);
  }
  for (const list of buckets.values()) {
    list.sort((a, b) => {
      const aSpec = a.specialNeeds !== 'NONE' ? 0 : 1;
      const bSpec = b.specialNeeds !== 'NONE' ? 0 : 1;
      if (aSpec !== bSpec) return aSpec - bSpec;
      return a.registerNo.localeCompare(b.registerNo);
    });
  }

  const okSeatsOrdered = Array.from(seatMeta.values())
    .filter((m) => !m.blocked && m.seat.status === 'OK')
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const placeReg = (reg, seatId) => {
    assignmentsBySeat.set(seatId, reg);
    incRoomCount(seatMeta.get(seatId).room.id, reg.groupKey, 1);
  };

  // Phase A: Priority placement for MOBILITY / SCRIBE
  const accessibleFrontSeats = okSeatsOrdered.filter(
    (m) => m.room.isAccessible && m.room.floor === 0 && m.seat.rowIndex <= 1
  );
  const specialQueue = eligible
    .filter((r) => r.specialNeeds === 'MOBILITY' || r.specialNeeds === 'SCRIBE')
    .sort((a, b) => a.registerNo.localeCompare(b.registerNo));

  const placedIds = new Set();
  for (const reg of specialQueue) {
    let best = null;
    let bestCost = Infinity;
    for (const m of accessibleFrontSeats) {
      if (assignmentsBySeat.has(m.seat.id)) continue;
      if (!isHardValid(m.seat.id, reg.groupKey, assignmentsBySeat, graph, seatMeta)) continue;
      const c = seatSoftCost(m.seat.id, reg, assignmentsBySeat, graph, seatMeta, roomSubjectCounts, config);
      if (c < bestCost) {
        bestCost = c;
        best = m;
      }
    }
    if (best) {
      placeReg(reg, best.seat.id);
      placedIds.add(reg.id);
      const bucket = buckets.get(reg.groupKey);
      const idx = bucket.findIndex((x) => x.id === reg.id);
      if (idx >= 0) bucket.splice(idx, 1);
    }
  }

  // Phase B: Largest-Group-First greedy placement + bounded 1-hop swap repair
  while (true) {
    let chosenGroup = null;
    let maxRemaining = 0;
    for (const [gk, list] of buckets.entries()) {
      if (list.length > maxRemaining || (list.length === maxRemaining && list.length > 0 && gk < chosenGroup)) {
        maxRemaining = list.length;
        chosenGroup = gk;
      }
    }
    if (!chosenGroup || maxRemaining === 0) break;

    const reg = buckets.get(chosenGroup).shift();
    if (placedIds.has(reg.id)) continue;

    let bestSeat = null;
    let bestCost = Infinity;
    for (const m of okSeatsOrdered) {
      if (assignmentsBySeat.has(m.seat.id)) continue;
      if (!isHardValid(m.seat.id, reg.groupKey, assignmentsBySeat, graph, seatMeta)) continue;
      const cost = seatSoftCost(m.seat.id, reg, assignmentsBySeat, graph, seatMeta, roomSubjectCounts, config);
      if (cost < bestCost) {
        bestCost = cost;
        bestSeat = m;
      }
    }

    if (bestSeat) {
      placeReg(reg, bestSeat.seat.id);
      placedIds.add(reg.id);
      continue;
    }

    const emptySeats = okSeatsOrdered.filter((m) => !assignmentsBySeat.has(m.seat.id));
    let repaired = false;
    for (const emptyM of emptySeats) {
      for (const [occSeatId, occReg] of assignmentsBySeat.entries()) {
        if (occReg.groupKey === reg.groupKey) continue;
        if (!isHardValid(emptyM.seat.id, occReg.groupKey, assignmentsBySeat, graph, seatMeta)) continue;

        assignmentsBySeat.delete(occSeatId);
        const fitsOld = isHardValid(occSeatId, reg.groupKey, assignmentsBySeat, graph, seatMeta);
        if (fitsOld) {
          incRoomCount(seatMeta.get(occSeatId).room.id, occReg.groupKey, -1);
          placeReg(occReg, emptyM.seat.id);
          placeReg(reg, occSeatId);
          placedIds.add(reg.id);
          repaired = true;
          break;
        }
        assignmentsBySeat.set(occSeatId, occReg);
      }
      if (repaired) break;
    }

    if (!repaired) unassigned.push(reg);
  }

  // Phase C: Bounded deterministic 2-swap local search
  const occupiedSeatIds = Array.from(assignmentsBySeat.keys()).sort((a, b) =>
    seatMeta.get(a).sortKey.localeCompare(seatMeta.get(b).sortKey)
  );

  for (let iter = 0; iter < maxIterations; iter++) {
    let improved = false;
    for (let i = 0; i < occupiedSeatIds.length; i++) {
      const sA = occupiedSeatIds[i];
      const regA = assignmentsBySeat.get(sA);
      if (regA.specialNeeds !== 'NONE' && seatMeta.get(sA).room.isAccessible && seatMeta.get(sA).seat.rowIndex <= 1) continue;
      const beforeA = pairLocalSoftPenalty(sA, regA, assignmentsBySeat, graph);
      if (beforeA === 0) continue;

      for (let j = i + 1; j < occupiedSeatIds.length; j++) {
        const sB = occupiedSeatIds[j];
        const regB = assignmentsBySeat.get(sB);
        if (regA.groupKey === regB.groupKey) continue;
        if (regB.specialNeeds !== 'NONE' && seatMeta.get(sB).room.isAccessible && seatMeta.get(sB).seat.rowIndex <= 1) continue;

        const beforeB = pairLocalSoftPenalty(sB, regB, assignmentsBySeat, graph);
        if (!swapMaintainsHardValidity(sA, sB, assignmentsBySeat, graph, seatMeta)) continue;

        assignmentsBySeat.set(sA, regB);
        assignmentsBySeat.set(sB, regA);
        const afterA = pairLocalSoftPenalty(sA, regB, assignmentsBySeat, graph);
        const afterB = pairLocalSoftPenalty(sB, regA, assignmentsBySeat, graph);

        if (afterA + afterB < beforeA + beforeB) {
          improved = true;
          break;
        }
        assignmentsBySeat.set(sA, regA);
        assignmentsBySeat.set(sB, regB);
      }
      if (improved) break;
    }
    if (!improved) break;
  }

  const assignments = [];
  for (const [seatId, reg] of assignmentsBySeat.entries()) {
    const meta = seatMeta.get(seatId);
    assignments.push({
      seatId,
      roomId: meta.room.id,
      registrationId: reg.id,
      conflictGroupId: reg.conflictGroupId || null,
      effectiveGroupKey: reg.groupKey,
      isPinned: false,
      movedFromSeatId: null,
    });
  }

  const scorecard = computeScorecard({
    assignmentsBySeat,
    seatMeta,
    rooms: activeRooms,
    registrations: eligible,
    graph,
    config,
  });

  return { seedKey, assignments, unassigned, scorecard };
}
