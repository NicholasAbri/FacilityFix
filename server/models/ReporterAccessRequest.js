const mongoose = require("mongoose");

const reporterAccessRequestSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

reporterAccessRequestSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
  },
);

reporterAccessRequestSchema.index({ createdAt: -1 });

module.exports = mongoose.model(
  "ReporterAccessRequest",
  reporterAccessRequestSchema,
);
