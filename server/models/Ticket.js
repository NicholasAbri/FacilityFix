const mongoose = require("mongoose");

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      required: true,
      unique: true,
    },

    location: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      required: true,
      trim: true,
    },

    urgency: {
      type: String,
      enum: [
        "Not urgent",
        "Needs attention soon",
        "Urgent",
        "Routine",
        "Urgent or safety concern",
      ],
      default: "Not urgent",
    },

    priority: {
      type: String,
      enum: ["Low", "Medium", "High"],
      default: null,
    },

    assignmentNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    // Repairer assignment acknowledgement tracking.
    assignmentNotificationPending: {
      type: Boolean,
      default: false,
    },

    assignmentNotificationAt: {
      type: Date,
      default: null,
    },

    assignmentNotificationAcknowledgedAt: {
      type: Date,
      default: null,
    },

    // Transactional email delivery tracking.
    submissionEmailSentAt: {
      type: Date,
      default: null,
    },

    assignmentEmailSentAt: {
      type: Date,
      default: null,
    },

    resolvedAt: {
      type: Date,
      default: null,
    },

    resolutionEmailSentAt: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: ["Submitted", "In Progress", "Work Completed", "Resolved"],
      default: "Submitted",
    },

    photoUrl: {
      type: String,
      default: "",
    },

    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    assignedRepairer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Ticket", ticketSchema);
