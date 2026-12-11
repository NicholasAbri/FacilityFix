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

// An event key makes retries idempotent without preventing legitimate later
// transitions back to a previously used value.
ticketEventSchema.index({ eventKey: 1 }, { unique: true });
ticketEventSchema.index({ ticket: 1, occurredAt: -1 });
ticketEventSchema.index({ actor: 1, occurredAt: -1 });
ticketEventSchema.index({ eventType: 1, occurredAt: -1 });

module.exports = mongoose.model("TicketEvent", ticketEventSchema);
