const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeDecisionReason,
  canReporterCancel,
  canManagerReject,
  canManagerCancelAssignment,
  canManagerStopWork,
} = require("./ticketDecision");

test("requires a non-empty decision reason and trims accepted input", () => {
  assert.equal(normalizeDecisionReason("").ok, false);
  assert.equal(normalizeDecisionReason("   ").ok, false);
  assert.deepEqual(normalizeDecisionReason("  Duplicate report  "), {
    ok: true,
    reason: "Duplicate report",
  });
});

test("rejects decision reasons longer than 1000 characters", () => {
  const result = normalizeDecisionReason("x".repeat(1001));
  assert.equal(result.ok, false);
  assert.match(result.message, /1000 characters/);
});

test("Reporter cancellation is limited to never-assigned Submitted tickets", () => {
  assert.equal(canReporterCancel({ status: "Submitted", hasBeenAssigned: false }), true);
  assert.equal(canReporterCancel({ status: "Submitted" }), true);
  assert.equal(canReporterCancel({ status: "Submitted", assignedRepairer: "repairer-id" }), false);
  assert.equal(canReporterCancel({ status: "Submitted", hasBeenAssigned: true }), false);
  assert.equal(canReporterCancel({ status: "In Progress" }), false);
  assert.equal(canReporterCancel({ status: "Cancelled" }), false);
});

test("Manager rejection is limited to never-assigned Submitted tickets", () => {
  assert.equal(canManagerReject({ status: "Submitted", hasBeenAssigned: false }), true);
  assert.equal(canManagerReject({ status: "Submitted", hasBeenAssigned: true }), false);
  assert.equal(canManagerReject({ status: "Submitted", assignedRepairer: "repairer-id" }), false);
});

test("Manager can cancel an assignment only before work starts", () => {
  assert.equal(canManagerCancelAssignment({ status: "Submitted", assignedRepairer: "repairer-id" }), true);
  assert.equal(canManagerCancelAssignment({ status: "In Progress", assignedRepairer: "repairer-id" }), false);
  assert.equal(canManagerCancelAssignment({ status: "Submitted" }), false);
});

test("Manager can stop work only on an assigned In Progress ticket", () => {
  assert.equal(canManagerStopWork({ status: "In Progress", assignedRepairer: "repairer-id" }), true);
  assert.equal(canManagerStopWork({ status: "Submitted", assignedRepairer: "repairer-id" }), false);
  assert.equal(canManagerStopWork({ status: "In Progress" }), false);
  assert.equal(canManagerStopWork({ status: "Work Completed", assignedRepairer: "repairer-id" }), false);
});
