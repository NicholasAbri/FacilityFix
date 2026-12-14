const test = require("node:test");
const assert = require("node:assert/strict");
const { serializeReporterTicketProgress } = require("./reporterTicketProgress");

function event(eventType, newValue, occurredAt, previousValue = null) {
  return { eventType, newValue, previousValue, occurredAt: new Date(occurredAt) };
}

test("serializes actual Reporter workflow milestones and timestamps", () => {
  const result = serializeReporterTicketProgress(
    {
      _id: "ticket-1",
      ticketNumber: "#FFX-26-000001",
      location: "Library",
      description: "Broken light",
      status: "In Progress",
      hasBeenAssigned: true,
      createdAt: new Date("2026-12-14T09:00:00Z"),
    },
    [
      event("ticket_created", {}, "2026-12-14T09:00:00Z"),
      event("assignment_changed", { repairerName: "Private name" }, "2026-12-14T10:00:00Z"),
      event("status_changed", "In Progress", "2026-12-14T11:00:00Z", "Submitted"),
    ],
  );

  assert.equal(result.steps[0].occurredAt.toISOString(), "2026-12-14T09:00:00.000Z");
  assert.equal(result.steps[1].occurredAt.toISOString(), "2026-12-14T10:00:00.000Z");
  assert.equal(result.steps[2].occurredAt.toISOString(), "2026-12-14T11:00:00.000Z");
  assert.equal(result.steps[2].current, true);
  assert.equal(result.steps[3].completed, false);
  assert.equal(JSON.stringify(result).includes("Private name"), false);
});

test("does not invent milestone timestamps for older tickets without event history", () => {
  const result = serializeReporterTicketProgress(
    {
      _id: "ticket-2",
      ticketNumber: "#FFX-26-000002",
      status: "Work Completed",
      createdAt: new Date("2026-12-13T08:00:00Z"),
    },
    [],
  );

  assert.equal(result.steps[0].occurredAt.toISOString(), "2026-12-13T08:00:00.000Z");
  assert.equal(result.steps[1].occurredAt, null);
  assert.equal(result.steps[2].occurredAt, null);
  assert.equal(result.steps[3].current, true);
});

test("returns a separate terminal state and reason for rejected tickets", () => {
  const result = serializeReporterTicketProgress(
    {
      _id: "ticket-3",
      ticketNumber: "#FFX-26-000003",
      status: "Rejected",
      createdAt: new Date("2026-12-14T08:00:00Z"),
    },
    [
      event("ticket_created", {}, "2026-12-14T08:00:00Z"),
      event("ticket_rejected", { status: "Rejected", reason: "Duplicate request" }, "2026-12-14T09:00:00Z", { status: "Submitted" }),
    ],
  );

  assert.equal(result.terminalEvent.label, "Ticket rejected");
  assert.equal(result.terminalEvent.reason, "Duplicate request");
  assert.equal(result.terminalEvent.occurredAt.toISOString(), "2026-12-14T09:00:00.000Z");
  assert.equal(result.steps[0].completed, true);
  assert.equal(result.steps[0].current, false);
});
