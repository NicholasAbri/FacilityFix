const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const TicketEvent = require("../models/TicketEvent");

function buildTicketEvent({ ticket, actor, eventType, previousValue = null, newValue = null, occurredAt = new Date() }) {
  if (!ticket?._id || !ticket?.ticketNumber) {
    throw new TypeError("A saved or saveable ticket is required to record ticket history.");
  }

  if (!actor?._id || !actor?.name || !actor?.role) {
    throw new TypeError("A verified authenticated actor is required to record ticket history.");
  }

  return {
    ticket: ticket._id,
    ticketNumber: ticket.ticketNumber,
    eventKey: `${ticket._id}:${eventType}:${randomUUID()}`,
    eventType,
    actor: actor._id,
    actorName: actor.name,
    actorRole: actor.role,
    previousValue,
    newValue,
    occurredAt,
  };
}

// Persist the ticket mutation and its immutable history in one MongoDB
// transaction. Atlas replica-set deployments support transactions; if the
// transaction cannot be committed, neither write is reported as successful.
async function persistTicketMutation({ ticket, actor, events = [], beforeSave }) {
  const session = await mongoose.startSession();

  try {
    const eventDocuments = events.map((event) =>
      buildTicketEvent({ ticket, actor, ...event }),
    );

    await session.withTransaction(async () => {
      if (typeof beforeSave === "function") {
        await beforeSave(session);
      }

      await ticket.save({ session });

      if (eventDocuments.length) {
        await TicketEvent.insertMany(eventDocuments, {
          session,
          ordered: true,
        });
      }
    });

    return ticket;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  buildTicketEvent,
  persistTicketMutation,
};
