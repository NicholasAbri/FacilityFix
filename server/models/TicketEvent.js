const mongoose = require("mongoose");

const ticketEventSchema = new mongoose.Schema(
  {
    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
      index: true,
    },
    ticketNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    eventKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    eventType: {
      type: String,
      enum: [
        "ticket_created",
        "assignment_changed",
        "status_changed",
        "priority_changed",
        "location_reviewed",
        "ticket_edited",
        "ticket_cancelled",
        "ticket_rejected",
        "assignment_cancelled",
        "work_stopped",
      ],
      required: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    actorRole: {
      type: String,
      enum: ["manager", "reporter", "repairer"],
      required: true,
    },
    previousValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Ticket history is append-only. Permit event creation, but reject attempts
// to rewrite or remove an event through normal Mongoose document/query APIs.
const IMMUTABLE_TICKET_EVENT_ERROR =
  "Ticket history events are append-only and cannot be modified or deleted.";

ticketEventSchema.pre("save", function preventTicketEventOverwrite() {
  if (!this.isNew) {
    throw new Error(IMMUTABLE_TICKET_EVENT_ERROR);
  }
});

for (const operation of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteMany",
  "findOneAndDelete",
]) {
  ticketEventSchema.pre(operation, function preventTicketEventQueryMutation() {
    throw new Error(IMMUTABLE_TICKET_EVENT_ERROR);
  });
}

ticketEventSchema.pre("bulkWrite", function preventTicketEventBulkWrite() {
  throw new Error(IMMUTABLE_TICKET_EVENT_ERROR);
});

ticketEventSchema.pre(
  "deleteOne",
  { query: true, document: false },
  function preventTicketEventQueryDelete() {
    throw new Error(IMMUTABLE_TICKET_EVENT_ERROR);
  },
);

ticketEventSchema.pre(
  "deleteOne",
  { document: true, query: false },
  function preventTicketEventDocumentDelete() {
    throw new Error(IMMUTABLE_TICKET_EVENT_ERROR);
  },
);

// An event key makes retries idempotent without preventing legitimate later
// transitions back to a previously used value.
ticketEventSchema.index({ eventKey: 1 }, { unique: true });
ticketEventSchema.index({ ticket: 1, occurredAt: -1 });
ticketEventSchema.index({ actor: 1, occurredAt: -1 });
ticketEventSchema.index({ eventType: 1, occurredAt: -1 });

module.exports = mongoose.model("TicketEvent", ticketEventSchema);
