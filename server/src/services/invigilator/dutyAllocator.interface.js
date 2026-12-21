/**
 * Future Phase Hook — Faculty Invigilator Duty Allocator Interface.
 * Wire implementations here without refactoring the seating engine or publish pipeline.
 */
export async function suggestInvigilators({ sessionId, roomAllocations, facultyPool, rules = {} }) {
  return {
    implemented: false,
    sessionId,
    roomCount: roomAllocations?.length ?? 0,
    availableFaculty: facultyPool?.length ?? 0,
    rules,
    suggestions: [],
  };
}

export async function onSessionPublished({ sessionId, snapshotId, actorId }) {
  // No-op stub for Phase 5 invigilator scheduling integration
  return { notified: false, sessionId, snapshotId, actorId };
}
