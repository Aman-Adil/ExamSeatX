import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFeasibility, solveSeating, reallocateDisruption } from '../index.js';

function makeRoom({ id, number, cols = 3, rows = 4, cap = 2, floor = 0, accessible = false, cctv = true, isOverflow = false, brokenKeys = [] }) {
  const broken = new Set(brokenKeys);
  const seats = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      for (let p = 1; p <= cap; p++) {
        seats.push({
          id: `${id}-C${c}R${r}S${p}`,
          colIndex: c,
          rowIndex: r,
          seatPos: p,
          label: `C${c + 1}-R${r + 1}-S${p}`,
          status: broken.has(`${c}-${r}-${p}`) ? 'BROKEN' : 'OK',
        });
      }
    }
  }
  return {
    id,
    roomNumber: number,
    blockCode: 'AB',
    floor,
    isAccessible: accessible,
    hasCctv: cctv,
    isOverflow,
    roomStatus: 'AVAILABLE',
    benchCapacity: cap,
    seats,
  };
}

function makeFixture() {
  const rooms = [
    makeRoom({ id: 'R1', number: 'AB-101', cols: 3, rows: 4, cap: 2, floor: 0, accessible: true, cctv: true, brokenKeys: ['0-2-1'] }),
    makeRoom({ id: 'R2', number: 'AB-102', cols: 3, rows: 4, cap: 2, floor: 1, accessible: false, cctv: false }),
    makeRoom({ id: 'R3', number: 'PG-205', cols: 3, rows: 4, cap: 2, floor: 0, accessible: true, cctv: true, isOverflow: true }),
  ];

  const regs = [];
  let idx = 0;
  const push = (count, subj, groupKey, special = 'NONE', excluded = false) => {
    for (let i = 0; i < count; i++) {
      idx += 1;
      regs.push({
        id: `REG-${idx}`,
        registerNo: `VJC23${String(idx).padStart(3, '0')}`,
        subjectId: subj,
        subjectCode: subj,
        groupKey,
        specialNeeds: special,
        isExcluded: excluded,
      });
    }
  };

  // DSD + LSD share GRP-LOGIC (intentional overlapping pair)
  push(10, 'DSD', 'GRP-LOGIC');
  push(10, 'LSD', 'GRP-LOGIC');
  push(12, 'DM', 'SUBJ:DM');
  push(8, 'THERMO', 'SUBJ:THERMO');
  push(2, 'DM', 'SUBJ:DM', 'MOBILITY');
  push(2, 'DSD', 'GRP-LOGIC', 'NONE', true); // DETAINED excluded

  return { rooms, regs };
}

test('feasibility flags deficit and suggests overflow remedy', () => {
  const { rooms, regs } = makeFixture();
  const tinyRooms = [rooms[0]]; // 23 usable seats < 42 eligible
  const report = checkFeasibility({ rooms: tinyRooms, registrations: regs, config: { adjacencyMode: 'HORIZONTAL_ONLY' } });
  assert.equal(report.feasible, false);
  assert.ok(report.warnings.some((w) => w.code === 'INSUFFICIENT_SEATS'));
  assert.ok(report.remedies.length > 0);
});

test('solver is deterministic, has 0 hard violations, separates DSD/LSD, and honors accessibility', () => {
  const { rooms, regs } = makeFixture();
  const run1 = solveSeating({
    rooms,
    registrations: regs,
    config: { adjacencyMode: 'HORIZONTAL_ONLY', prioritizeCctv: true },
    seedKey: 'unit-test',
  });
  const run2 = solveSeating({
    rooms,
    registrations: regs,
    config: { adjacencyMode: 'HORIZONTAL_ONLY', prioritizeCctv: true },
    seedKey: 'unit-test',
  });

  assert.equal(run1.unassigned.length, 0);
  assert.equal(run1.scorecard.hardViolations, 0);
  assert.equal(run1.scorecard.accessibilityPct, 100);
  assert.equal(run1.assignments.length, 42); // 2 detained excluded
  assert.ok(!run1.assignments.some((a) => a.seatId === 'R1-C0R2S1'), 'Broken seat must never be assigned');
  assert.deepEqual(run1.assignments, run2.assignments, 'Solver must be strictly deterministic');
});

test('disruption re-allocation pins unaffected rooms and moves only displaced students', () => {
  const { rooms, regs } = makeFixture();
  const initial = solveSeating({
    rooms,
    registrations: regs,
    config: { adjacencyMode: 'HORIZONTAL_ONLY' },
    seedKey: 'disrupt',
  });

  const beforeR1 = new Map(initial.assignments.filter((a) => a.roomId === 'R1').map((a) => [a.registrationId, a.seatId]));
  const result = reallocateDisruption({
    currentAssignments: initial.assignments,
    rooms,
    registrations: regs,
    disruption: { type: 'ROOM_OUT_OF_ORDER', targetRoomId: 'R2' },
    config: { adjacencyMode: 'HORIZONTAL_ONLY' },
  });

  assert.equal(result.unassigned.length, 0);
  assert.equal(result.scorecard.hardViolations, 0);
  assert.ok(result.moves.length > 0);

  // Every student originally in unaffected room R1 MUST remain in their exact original seat
  for (const [regId, seatId] of beforeR1.entries()) {
    const after = result.assignments.find((a) => a.registrationId === regId);
    assert.equal(after.seatId, seatId, `Unaffected student ${regId} must remain pinned`);
    assert.equal(after.isPinned, true);
  }
});

test('KTU_COLUMN_ORDER seats same class behind by register number and different class on opposite bench end', () => {
  const rooms = [
    makeRoom({ id: 'K1', number: 'IT-101', cols: 2, rows: 5, cap: 2, floor: 0, accessible: false, cctv: true }),
  ];
  const regs = [];
  for (let i = 1; i <= 10; i++) {
    regs.push({ id: `IT-${i}`, registerNo: `VJC23IT${String(i).padStart(3, '0')}`, subjectId: 'IT1', subjectCode: 'ITT201', groupKey: 'GRP-IT', specialNeeds: 'NONE', isExcluded: false });
    regs.push({ id: `CS-${i}`, registerNo: `VJC23CS${String(i).padStart(3, '0')}`, subjectId: 'CS1', subjectCode: 'CST203', groupKey: 'GRP-CS', specialNeeds: 'NONE', isExcluded: false });
  }

  const res = solveSeating({
    rooms,
    registrations: regs,
    config: { seatingStyle: 'KTU_COLUMN_ORDER' },
    seedKey: 'ktu-test',
  });

  assert.equal(res.unassigned.length, 0);
  assert.equal(res.scorecard.hardViolations, 0);

  // Check column 0, left lane (pos 1): must be strictly ascending register numbers of same group!
  const leftLane = [0, 1, 2, 3, 4].map((r) => {
    const a = res.assignments.find((x) => x.seatId === `K1-C0R${r}S1`);
    return regs.find((rg) => rg.id === a.registrationId);
  });
  const rightLane = [0, 1, 2, 3, 4].map((r) => {
    const a = res.assignments.find((x) => x.seatId === `K1-C0R${r}S2`);
    return regs.find((rg) => rg.id === a.registrationId);
  });

  assert.equal(new Set(leftLane.map((x) => x.groupKey)).size, 1, 'Left lane must be same class');
  assert.equal(new Set(rightLane.map((x) => x.groupKey)).size, 1, 'Right lane must be same class');
  assert.notEqual(leftLane[0].groupKey, rightLane[0].groupKey, 'Opposite ends must be different subjects/groups');

  for (let i = 1; i < leftLane.length; i++) {
    assert.ok(leftLane[i].registerNo > leftLane[i - 1].registerNo, 'Students behind must be ordered by register no');
    assert.ok(rightLane[i].registerNo > rightLane[i - 1].registerNo, 'Students behind must be ordered by register no');
  }
});
