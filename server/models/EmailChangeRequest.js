const mongoose = require("mongoose");

const emailChangeRequestSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    currentEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    newEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    tokenHash: {
      type: String,
      select: false,
      sparse: true,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    stage: {
      type: String,
      enum: ["manager_approval", "verification"],
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "expired"],
      default: "pending",
      required: true,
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
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

emailChangeRequestSchema.index(
  { user: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
  },
);

emailChangeRequestSchema.index(
  { tokenHash: 1 },
  {
    unique: true,
    sparse: true,
  },
);

module.exports = mongoose.model("EmailChangeRequest", emailChangeRequestSchema);
