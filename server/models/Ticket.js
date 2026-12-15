const mongoose = require("mongoose");

const locationSnapshotSchema = new mongoose.Schema(
  {
    facilityName: { type: String, trim: true, default: "" },
    floorName: { type: String, trim: true, default: "" },
    spaceTypeName: { type: String, trim: true, default: "" },
    spaceName: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "", maxlength: 500 },
    displayText: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      required: true,
      unique: true,
    },

    // Human-readable location kept for existing ticket cards and legacy records.
    location: {
      type: String,
      required: true,
      trim: true,
    },

    // Stable references to the facility catalogue. Embedded floor/space IDs are
    // retained even if their names are changed or their records are archived.
    locationType: {
      type: String,
      enum: ["registered", "unlisted", "legacy"],
      default: "legacy",
      required: true,
    },
    facilityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Facility",
      default: null,
    },
    floorId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    spaceTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    spaceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    locationSnapshot: {
      type: locationSnapshotSchema,
      default: () => ({}),
    },
    locationReviewStatus: {
      type: String,
      enum: ["not_required", "pending", "completed"],
      default: "not_required",
      required: true,
    },
    locationReviewedAt: {
      type: Date,
      default: null,
    },
    locationReviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    locationReviewAction: {
      type: String,
      enum: ["marked_reviewed", "added_to_catalogue"],
      default: null,
    },
    locationCatalogueSpaceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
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
      enum: ["Submitted", "In Progress", "Work Completed", "Resolved", "Rejected", "Cancelled"],
      default: "Submitted",
    },

    // Historical assignment marker prevents Reporter rights from returning
    // after a Manager cancels an assignment.
    hasBeenAssigned: {
      type: Boolean,
      default: false,
    },

    closureType: {
      type: String,
      enum: ["cancelled", "rejected"],
      default: null,
    },

    closureReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    closedAt: {
      type: Date,
      default: null,
    },

    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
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

// Conversation visibility checks often resolve tickets by their current owner or assignee.
ticketSchema.index({ reporter: 1 });
ticketSchema.index({ assignedRepairer: 1 });

ticketSchema.pre("validate", function () {
  if (this.locationType === "registered") {
    ["facilityId", "floorId", "spaceTypeId", "spaceId"].forEach((field) => {
      if (!this[field]) {
        this.invalidate(field, "Registered ticket locations require a complete facility location reference.");
      }
    });

    if (this.locationReviewStatus !== "not_required") {
      this.invalidate("locationReviewStatus", "Registered locations do not require location review.");
    }
  }

  if (this.locationType === "unlisted") {
    if (!this.facilityId) {
      this.invalidate("facilityId", "An unlisted location must reference the facility being reported.");
    }

    if (!this.locationSnapshot?.description?.trim()) {
      this.invalidate("locationSnapshot.description", "Describe the unlisted location.");
    }

    if (!["pending", "completed"].includes(this.locationReviewStatus)) {
      this.invalidate("locationReviewStatus", "An unlisted location must be pending or completed review.");
    }
  }
});

module.exports = mongoose.model("Ticket", ticketSchema);
