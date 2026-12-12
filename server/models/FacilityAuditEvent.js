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
      index: true,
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
      ],
      required: true,
    },
    targetType: {
      type: String,
      enum: ["facility", "floor", "space_type", "space", "location_catalogue"],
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

facilityAuditEventSchema.index({ facility: 1, createdAt: -1, _id: -1 });
facilityAuditEventSchema.index({ actor: 1, createdAt: -1 });
facilityAuditEventSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model("FacilityAuditEvent", facilityAuditEventSchema);
