const mongoose = require("mongoose");
const { SESSION_IDLE_TIMEOUT_MS } = require("../constants/session");

const sessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 20,
      maxlength: 100,
    },
    tokenVersion: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger,
    },
    lastActivityAt: {
      type: Date,
      required: true,
    },
    idleExpiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

sessionSchema.index(
  { idleExpiresAt: 1 },
  { expireAfterSeconds: 0, name: "session_idle_expiry_ttl" },
);
sessionSchema.index({ user: 1, revokedAt: 1, idleExpiresAt: 1 });

sessionSchema.methods.isActiveAt = function (date = new Date()) {
  return !this.revokedAt && this.idleExpiresAt > date;
};

sessionSchema.methods.extendActivity = function (date = new Date()) {
  if (!this.isActiveAt(date)) return false;
  this.lastActivityAt = date;
  this.idleExpiresAt = new Date(date.getTime() + SESSION_IDLE_TIMEOUT_MS);
  return true;
};

sessionSchema.methods.revokeAt = function (date = new Date()) {
  if (!this.isActiveAt(date)) return false;
  this.revokedAt = date;
  // Expire the record promptly; authentication also checks revokedAt directly.
  this.idleExpiresAt = date;
  return true;
};

module.exports = mongoose.model("Session", sessionSchema);
