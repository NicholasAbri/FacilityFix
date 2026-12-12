const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  buildLocationReport,
  buildRepairerWorkload,
  buildTicketQuery,
  buildTrends,
  createCsv,
  parseReportFilters,
  rowsForCsv,
  serializeTicket,
  ticketIdsForRepairerConditions,
} = require("./reports");

const reporterId = new mongoose.Types.ObjectId();
const repairerId = new mongoose.Types.ObjectId();
const otherRepairerId = new mongoose.Types.ObjectId();

test("report filters accept the supported category and criteria", () => {
  const filters = parseReportFilters({
    category: "ticket-history",
    from: "2026-01-01",
    to: "2026-01-31",
    status: "Resolved",
    urgency: "Urgent",
  });

  assert.equal(filters.category, "ticket-history");
  assert.equal(filters.status, "Resolved");
  assert.equal(filters.urgency, "Urgent");
  assert.equal(filters.priority, undefined);
  assert.equal(filters.createdAt.$gte.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(filters.createdAt.$lte.toISOString(), "2026-01-31T23:59:59.999Z");
});

test("report filters reject invalid dates, ranges, categories and statuses", () => {
  assert.throws(() => parseReportFilters({ from: "not-a-date" }), /valid report date/i);
  assert.throws(
    () => parseReportFilters({ from: "2026-02-01", to: "2026-01-01" }),
    /start date/i,
  );
  assert.throws(() => parseReportFilters({ category: "internal-messages" }), /category/i);
  assert.throws(() => parseReportFilters({ status: "Unknown" }), /status/i);
  assert.throws(() => parseReportFilters({ urgency: "Routine" }), /urgency/i);
});

test("report filters reject malformed object identifiers", () => {
  assert.throws(() => parseReportFilters({ floorId: "not-an-id" }), /filters is invalid/i);
});

test("report query always scopes reporters to their own tickets", () => {
  const query = buildTicketQuery("reporter", reporterId, {
    reporterId: otherRepairerId,
    status: "Resolved",
  });

  assert.equal(query.reporter.toString(), reporterId.toString());
  assert.equal(query.status, "Resolved");
});

test("current urgency filters include matching legacy stored values", () => {
  const filters = parseReportFilters({ urgency: "Not urgent" });
  const query = buildTicketQuery("manager", new mongoose.Types.ObjectId(), filters);
  assert.deepEqual(query.urgency.$in, ["Not urgent", "Routine"]);
});

test("repairer report query returns no tickets when their history scope is empty", () => {
  const query = buildTicketQuery("repairer", repairerId, {}, []);
  assert.deepEqual(query._id.$in, []);
});

test("repairer assignment history query includes assignments later cancelled by the Manager", () => {
  const query = ticketIdsForRepairerConditions(repairerId);
  assert.deepEqual(query.eventType.$in, ["assignment_changed", "assignment_cancelled"]);
  assert.equal(query.$or[0]["newValue.repairerId"], repairerId);
  assert.equal(query.$or[1]["previousValue.repairerId"], repairerId);
});

test("repairer workload records Manager-cancelled assignments separately", () => {
  const ticketId = new mongoose.Types.ObjectId();
  const rows = buildRepairerWorkload([], [{
    ticket: ticketId,
    eventType: "assignment_cancelled",
    previousValue: { repairerId, repairerName: "Repairer One" },
    newValue: { assignedRepairer: null, reason: "Schedule changed" },
  }]);

  const repairer = rows.find((row) => row.repairerId === repairerId.toString());
  assert.equal(repairer.ticketsAssigned, 1);
  assert.equal(repairer.assignmentsCancelled, 1);
  assert.equal(repairer.currentlyAssigned, 0);
});

test("trend reports group ticket creation by month, status and urgency", () => {
  const trends = buildTrends([
    { createdAt: new Date("2026-01-02T10:00:00Z"), status: "Submitted", urgency: "Urgent" },
    { createdAt: new Date("2026-01-17T10:00:00Z"), status: "Resolved", urgency: "Urgent" },
    { createdAt: new Date("2026-02-03T10:00:00Z"), status: "Resolved", urgency: "Routine" },
  ]);

  assert.deepEqual(trends.monthly, [
    { month: "2026-01", count: 2 },
    { month: "2026-02", count: 1 },
  ]);
  assert.deepEqual(trends.byStatus, [
    { status: "Submitted", count: 1 },
    { status: "Resolved", count: 2 },
  ]);
  assert.deepEqual(trends.byUrgency, [
    { urgency: "Not urgent", count: 1 },
    { urgency: "Urgent", count: 2 },
  ]);
});

test("location reports use preserved location snapshots", () => {
  const rows = buildLocationReport([
    {
      status: "Resolved",
      location: "Old free text",
      locationSnapshot: { displayText: "Ground · Office · Reception", floorName: "Ground", spaceTypeName: "Office", spaceName: "Reception" },
    },
    {
      status: "Submitted",
      location: "Old free text",
      locationSnapshot: { displayText: "Ground · Office · Reception", floorName: "Ground", spaceTypeName: "Office", spaceName: "Reception" },
    },
  ]);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].location, "Ground · Office · Reception");
  assert.equal(rows[0].tickets, 2);
  assert.equal(rows[0].unresolved, 1);
});

test("repairer workload counts historical assignments, reassignment and completion", () => {
  const ticketOne = new mongoose.Types.ObjectId();
  const ticketTwo = new mongoose.Types.ObjectId();
  const rows = buildRepairerWorkload([], [
    {
      ticket: ticketOne,
      eventType: "assignment_changed",
      previousValue: null,
      newValue: { repairerId, repairerName: "Repairer One" },
    },
    {
      ticket: ticketOne,
      eventType: "assignment_changed",
      previousValue: { repairerId, repairerName: "Repairer One" },
      newValue: { repairerId: otherRepairerId, repairerName: "Repairer Two" },
    },
    {
      ticket: ticketTwo,
      eventType: "status_changed",
      actor: repairerId,
      actorName: "Repairer One",
      actorRole: "repairer",
      newValue: "Work Completed",
    },
  ]);

  const first = rows.find((row) => row.repairerId === repairerId.toString());
  assert.equal(first.ticketsAssigned, 1);
  assert.equal(first.reassignedAway, 1);
  assert.equal(first.completedByRepairer, 1);
});

test("repairer report does not expose another repairer's current assignment", () => {
  const ticket = {
    _id: new mongoose.Types.ObjectId(),
    ticketNumber: "#FFX-26-000001",
    createdAt: new Date(),
    updatedAt: new Date(),
    status: "Submitted",
    urgency: "Urgent",
    priority: "High",
    description: "Leak",
    location: "Ground floor",
    locationSnapshot: {},
    reporter: { name: "Reporter" },
    assignedRepairer: { _id: otherRepairerId, name: "New Repairer" },
  };

  const row = serializeTicket(ticket, "repairer", repairerId, []);
  assert.equal(row.assignedRepairerName, "");
  assert.equal(row.priority, undefined);
  assert.equal(row.urgency, "Urgent");
});

test("CSV export quotes cells and neutralizes spreadsheet formulas", () => {
  const csv = createCsv({
    category: "ticket-history",
    tickets: [{
      ticketNumber: "#FFX-26-000001",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      status: "Submitted",
      urgency: "Urgent",
      location: "=HYPERLINK(\"https://example.com\")",
      floor: "",
      spaceType: "",
      space: "",
      reporterName: "A \"Quoted\" Name",
      assignedRepairerName: "",
      history: [{
        eventType: "assignment_changed",
        actorName: "Manager",
        actorRole: "manager",
        previousValue: null,
        newValue: { repairerName: "Repairer One" },
        occurredAt: "2026-01-02T00:00:00.000Z",
      }],
    }],
  });

  assert.match(csv, /"Report","ticket-history"/);
  assert.match(csv, /"recordedActivity"/);
  assert.doesNotMatch(csv, /"priority"/);
  assert.match(csv, /assignment_changed/);
  assert.match(csv, /"From","All available dates"/);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /""Quoted""/);
});

test("maintenance trend CSV includes monthly, status and urgency breakdowns", () => {
  const rows = rowsForCsv({
    category: "maintenance-trends",
    data: {
      monthly: [{ month: "2026-01", count: 3 }],
      byStatus: [{ status: "Resolved", count: 2 }],
      byUrgency: [{ urgency: "Urgent", count: 1 }],
    },
  });

  assert.deepEqual(rows, [
    { section: "Monthly submissions", periodOrValue: "2026-01", tickets: 3 },
    { section: "Current status", periodOrValue: "Resolved", tickets: 2 },
    { section: "Urgency", periodOrValue: "Urgent", tickets: 1 },
  ]);
});

