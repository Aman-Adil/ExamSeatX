/**
 * Builds deterministic hard & soft adjacency edge lists for every room blueprint.
 * Seat coordinate model:
 *   x = colIndex * benchCapacity + (seatPos - 1)
 *   Same row, |posA - posB| = 1 -> HORIZONTAL_INTRA (always HARD)
 *   Same row, adjacent col edges -> HORIZONTAL_INTER (HARD if treatAisleAsAdjacent, else SOFT)
 *   Same col, same pos, |rowA - rowB| = 1 -> VERTICAL (HARD in CROSS / EIGHT_NEIGHBOR, else SOFT)
 *   |rowA - rowB| = 1 and |xA - xB| = 1 -> DIAGONAL (HARD in EIGHT_NEIGHBOR, else SOFT)
 */
export function buildAdjacencyGraph(rooms, config = {}) {
  const mode = config.adjacencyMode || 'HORIZONTAL_ONLY';
  const treatAisleAsAdjacent = Boolean(config.treatAisleAsAdjacent);

  const hardEdges = new Map(); // seatId -> Set<seatId>
  const softEdges = new Map(); // seatId -> Array<{ neighborId, type }>
  const allNeighbors = new Map(); // seatId -> Set<seatId> (for buffer spacing)

  const ensure = (seatId) => {
    if (!hardEdges.has(seatId)) hardEdges.set(seatId, new Set());
    if (!softEdges.has(seatId)) softEdges.set(seatId, []);
    if (!allNeighbors.has(seatId)) allNeighbors.set(seatId, new Set());
  };

  const addEdge = (aId, bId, type, isHard) => {
    ensure(aId);
    ensure(bId);
    if (type === 'HORIZONTAL_INTRA' || type === 'HORIZONTAL_INTER') {
      allNeighbors.get(aId).add(bId);
      allNeighbors.get(bId).add(aId);
    }
    if (isHard) {
      hardEdges.get(aId).add(bId);
      hardEdges.get(bId).add(aId);
    } else {
      softEdges.get(aId).push({ neighborId: bId, type });
      softEdges.get(bId).push({ neighborId: aId, type });
    }
  };

  for (const room of rooms) {
    const cap = room.benchCapacity || 2;
    const seats = room.seats || [];
    for (const s of seats) ensure(s.id);

    for (let i = 0; i < seats.length; i++) {
      const a = seats[i];
      const ax = a.colIndex * cap + (a.seatPos - 1);

      for (let j = i + 1; j < seats.length; j++) {
        const b = seats[j];
        const bx = b.colIndex * cap + (b.seatPos - 1);
        const dRow = Math.abs(a.rowIndex - b.rowIndex);
        const dCol = Math.abs(a.colIndex - b.colIndex);
        const dPos = Math.abs(a.seatPos - b.seatPos);
        const dX = Math.abs(ax - bx);

        if (dRow === 0 && dCol === 0 && dPos === 1) {
          addEdge(a.id, b.id, 'HORIZONTAL_INTRA', true);
        } else if (dRow === 0 && dCol === 1 && dX === 1) {
          addEdge(a.id, b.id, 'HORIZONTAL_INTER', treatAisleAsAdjacent);
        } else if (dRow === 1 && dCol === 0 && dPos === 0) {
          addEdge(a.id, b.id, 'VERTICAL', mode === 'CROSS' || mode === 'EIGHT_NEIGHBOR');
        } else if (dRow === 1 && dX === 1) {
          addEdge(a.id, b.id, 'DIAGONAL', mode === 'EIGHT_NEIGHBOR');
        }
      }
    }
  }

  return { hardEdges, softEdges, allNeighbors };
}
