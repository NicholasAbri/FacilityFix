const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { buildTicketEvent } = require("./ticketEvents");

function inputs(overrides = {}) {
  return {
    ticket: {
      _id: new mongoose.Types.ObjectId(),
      ticketNumber: "#FFX-26-000001",
    },
    actor: {
      _id: new mongoose.Types.ObjectId(),
      name: "Facility Manager",
      role: "manager",
    },
    eventType: "status_changed",
    previousValue: "Submitted",
    newValue: "In Progress",
    ...overrides,
  };
}

test("builds an event using the authenticated actor and ticket snapshots", () => {
  const values = inputs();
  const event = buildTicketEvent(values);

  assert.equal(event.ticket, values.ticket._id);
  assert.equal(event.ticketNumber, values.ticket.ticketNumber);
  assert.equal(event.actor, values.actor._id);
  assert.equal(event.actorName, values.actor.name);
  assert.equal(event.actorRole, values.actor.role);
  assert.equal(event.previousValue, "Submitted");
  assert.equal(event.newValue, "In Progress");
  assert.ok(event.eventKey.startsWith(values.ticket._id.toString()));
  assert.ok(event.occurredAt instanceof Date);
});

test("rejects an event without a ticket identity", () => {
  assert.throws(
    () => buildTicketEvent(inputs({ ticket: null })),
    /ticket is required/i,
  );
});

test("rejects an event without an authenticated actor snapshot", () => {
  assert.throws(
    () => buildTicketEvent(inputs({ actor: { _id: new mongoose.Types.ObjectId() } })),
    /authenticated actor is required/i,
  );
});

test("uses the supplied event timestamp", () => {
  const occurredAt = new Date("2026-12-11T12:00:00.000Z");
  const event = buildTicketEvent(inputs({ occurredAt }));
  assert.equal(event.occurredAt, occurredAt);
});
