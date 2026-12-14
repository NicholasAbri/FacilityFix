const test = require("node:test");
const assert = require("node:assert/strict");

const { serializeReporterBoardTicket } = require("./reporterBoard");

test("Reporter facility board exposes only the approved public ticket fields", () => {
  const currentReporterId = "reporter-current";
  const ticket = {
    _id: "ticket-1",
    ticketNumber: "FFX-26-000001",
    location: "Ground floor · Reception",
    description: "The ceiling light is not working.",
    urgency: "Urgent or safety concern",
    status: "Submitted",
    createdAt: new Date("2026-12-14T10:00:00.000Z"),
    updatedAt: new Date("2026-12-14T11:00:00.000Z"),
    reporter: {
      _id: "reporter-other",
      name: "Alex Reporter",
      email: "alex@example.com",
    },
    assignedRepairer: { _id: "repairer-1", name: "Repairer Name" },
    assignmentNotes: "Private access instructions",
    assignmentNotificationPending: true,
    photoUrl: "https://example.com/private-photo.jpg",
    closureReason: "Private closure context",
  };

  const result = serializeReporterBoardTicket(ticket, currentReporterId);

  assert.deepEqual(Object.keys(result).sort(), [
    "createdAt",
    "description",
    "id",
    "isOwnTicket",
    "location",
    "reporterName",
    "status",
    "ticketNumber",
    "updatedAt",
    "urgency",
  ]);
  assert.equal(result.reporterName, "Alex Reporter");
  assert.equal(result.isOwnTicket, false);
  assert.equal(result.urgency, "Urgent");
  assert.equal("email" in result, false);
  assert.equal("photoUrl" in result, false);
  assert.equal("assignmentNotes" in result, false);
  assert.equal("assignedRepairer" in result, false);
});

test("Reporter facility board marks only the signed-in Reporter's own ticket", () => {
  const result = serializeReporterBoardTicket({
    _id: "ticket-2",
    ticketNumber: "FFX-26-000002",
    reporter: { _id: "reporter-current", name: "Current Reporter" },
  }, "reporter-current");

  assert.equal(result.isOwnTicket, true);
  assert.equal(result.reporterName, "Current Reporter");
});

test("Reporter facility board supports missing reporter records safely", () => {
  const result = serializeReporterBoardTicket({
    _id: "ticket-3",
    ticketNumber: "FFX-26-000003",
    reporter: null,
  }, "reporter-current");

  assert.equal(result.reporterName, "Former Reporter");
  assert.equal(result.isOwnTicket, false);
});
