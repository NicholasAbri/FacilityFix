const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const TicketEvent = require("./TicketEvent");

function makeEvent(overrides = {}) {
  return new TicketEvent({
    ticket: new mongoose.Types.ObjectId(),
    ticketNumber: "#FFX-26-000001",
    eventKey: "ticket:1:created",
    eventType: "ticket_created",
    actor: new mongoose.Types.ObjectId(),
    actorName: "Test Reporter",
    actorRole: "reporter",
    newValue: { status: "Submitted" },
    ...overrides,
  });
}

test("accepts a valid ticket creation event", async () => {
  const event = makeEvent();
  await assert.doesNotReject(event.validate());
  assert.equal(event.eventType, "ticket_created");
});

test("requires ticket, ticket number, event key and actor snapshots", async () => {
  const event = new TicketEvent({ eventType: "ticket_created" });
  await assert.rejects(event.validate(), (error) => {
    for (const field of [
      "ticket",
      "ticketNumber",
      "eventKey",
      "actor",
      "actorName",
      "actorRole",
    ]) assert.ok(error.errors[field], field);
    return true;
  });
});

test("rejects unsupported event types and actor roles", async () => {
  const event = makeEvent({ eventType: "message_sent", actorRole: "owner" });
  await assert.rejects(event.validate(), (error) => {
    assert.ok(error.errors.eventType);
    assert.ok(error.errors.actorRole);
    return true;
  });
});

test("supports historical assignment snapshots", async () => {
  const previousRepairer = new mongoose.Types.ObjectId();
  const nextRepairer = new mongoose.Types.ObjectId();
  const event = makeEvent({
    eventType: "assignment_changed",
    previousValue: {
      repairerId: previousRepairer,
      repairerName: "Former Repairer",
    },
    newValue: {
      repairerId: nextRepairer,
      repairerName: "New Repairer",
    },
  });

  await assert.doesNotReject(event.validate());
  assert.equal(event.previousValue.repairerName, "Former Repairer");
  assert.equal(event.newValue.repairerName, "New Repairer");
});

test("supports status, priority and location review snapshots", async () => {
  const events = [
    makeEvent({
      eventType: "status_changed",
      previousValue: "Submitted",
      newValue: "In Progress",
    }),
    makeEvent({
      eventType: "priority_changed",
      previousValue: null,
      newValue: "High",
    }),
    makeEvent({
      eventType: "location_reviewed",
      previousValue: { reviewStatus: "pending" },
      newValue: { reviewStatus: "completed", action: "marked_reviewed" },
    }),
    makeEvent({
      eventType: "ticket_edited",
      previousValue: { location: "Old location", description: "Old issue" },
      newValue: { location: "New location", description: "Updated issue" },
    }),
    makeEvent({
      eventType: "ticket_cancelled",
      previousValue: { status: "Submitted" },
      newValue: { status: "Cancelled", reason: "No longer required" },
    }),
    makeEvent({
      eventType: "ticket_rejected",
      previousValue: { status: "Submitted" },
      newValue: { status: "Rejected", reason: "Duplicate submission" },
    }),
    makeEvent({
      eventType: "assignment_cancelled",
      previousValue: { repairerName: "Former Repairer" },
      newValue: { assignedRepairer: null, reason: "Schedule changed" },
    }),
    makeEvent({
      eventType: "work_stopped",
      previousValue: { status: "In Progress" },
      newValue: { status: "Cancelled", reason: "Work no longer required" },
    }),
  ];

  for (const event of events) await assert.doesNotReject(event.validate());
});

test("requires a valid timestamp", async () => {
  const event = makeEvent({ occurredAt: "not-a-date" });
  await assert.rejects(event.validate(), (error) =>
    Boolean(error.errors.occurredAt),
  );
});

test("prevents existing ticket history events from being updated or deleted", async () => {
  const immutableMessage = /append-only and cannot be modified or deleted/;
  const event = makeEvent();
  event.isNew = false;

  await assert.rejects(event.save(), immutableMessage);
  await assert.rejects(event.deleteOne(), immutableMessage);

  const queryMutations = [
    () => TicketEvent.updateOne({}, { $set: { eventType: "status_changed" } }),
    () => TicketEvent.updateMany({}, { $set: { eventType: "status_changed" } }),
    () => TicketEvent.findOneAndUpdate({}, { $set: { eventType: "status_changed" } }),
    () => TicketEvent.replaceOne({}, makeEvent()),
    () => TicketEvent.findOneAndReplace({}, makeEvent()),
    () => TicketEvent.deleteOne({}),
    () => TicketEvent.deleteMany({}),
    () => TicketEvent.findOneAndDelete({}),
  ];

  for (const buildMutation of queryMutations) {
    await assert.rejects(buildMutation().exec(), immutableMessage);
  }

  await assert.rejects(
    TicketEvent.bulkWrite([
      {
        updateOne: {
          filter: {},
          update: { $set: { eventType: "status_changed" } },
        },
      },
    ]),
    immutableMessage,
  );
});
