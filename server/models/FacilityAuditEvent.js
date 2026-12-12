const mongoose = require("mongoose");

const changeSchema = new mongoose.Schema(
  {
    field: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    before: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    after: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false },
);

const facilityAuditEventSchema = new mongoose.Schema(
  {
    facility: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Facility",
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
      enum: ["manager"],
      required: true,
    },
    action: {
      type: String,
      enum: [
        "facility_created",
        "facility_updated",
        "floor_added",
        "floors_reordered",
        "floor_renamed",
        "floor_archived",
        "space_type_added",
        "space_type_renamed",
        "space_type_archived",
        "spaces_added",
        "space_updated",
        "space_archived",
        "setup_completed",
        "reporter_authorized",
        "reporter_authorization_updated",
        "reporter_access_reactivated",
        "reporter_access_revoked",
        "repairer_authorized",
        "repairer_authorization_updated",
        "repairer_access_reactivated",
        "repairer_access_revoked",
        "reporter_access_approved",
        "reporter_access_rejected",
        "profile_photo_approved",
        "profile_photo_rejected",
        "repairer_email_change_approved",
        "repairer_email_change_rejected",
        "repairer_email_verification_delivery_failed",
      ],
      required: true,
    },
    targetType: {
      type: String,
      enum: [
        "facility",
        "floor",
        "space_type",
        "space",
        "location_catalogue",
        "reporter_authorization",
        "repairer_authorization",
        "reporter_access_request",
        "profile_photo_request",
        "email_change_request",
      ],
      required: true,
    },
    targetId: {
      type: String,
      default: "",
      maxlength: 100,
    },
    targetName: {
      type: String,
      default: "",
      trim: true,
      maxlength: 200,
    },
    changes: {
      type: [changeSchema],
      default: [],
      validate: {
        validator(value) {
          return Array.isArray(value) && value.length <= 120;
        },
        message: "An audit event cannot contain more than 120 change entries.",
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Audit history is append-only at the application-model layer. New records
// can be inserted, but existing events cannot be updated or deleted through
// normal Mongoose document or query operations.
const IMMUTABLE_AUDIT_ERROR =
  "Facility audit events are append-only and cannot be modified or deleted.";

facilityAuditEventSchema.pre("save", function preventAuditOverwrite() {
  if (!this.isNew) {
    throw new Error(IMMUTABLE_AUDIT_ERROR);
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
  facilityAuditEventSchema.pre(operation, function preventAuditQueryMutation() {
    throw new Error(IMMUTABLE_AUDIT_ERROR);
  });
}

facilityAuditEventSchema.pre("bulkWrite", function preventAuditBulkWrite() {
  throw new Error(IMMUTABLE_AUDIT_ERROR);
});

facilityAuditEventSchema.pre(
  "deleteOne",
  { query: true, document: false },
  function preventAuditQueryDelete() {
    throw new Error(IMMUTABLE_AUDIT_ERROR);
  },
);

facilityAuditEventSchema.pre(
  "deleteOne",
  { document: true, query: false },
  function preventAuditDocumentDelete() {
    throw new Error(IMMUTABLE_AUDIT_ERROR);
  },
);

facilityAuditEventSchema.index({ facility: 1, createdAt: -1, _id: -1 });
facilityAuditEventSchema.index({ actor: 1, createdAt: -1 });
facilityAuditEventSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model("FacilityAuditEvent", facilityAuditEventSchema);
