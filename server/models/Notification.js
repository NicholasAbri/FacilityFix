const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sourceType: {
      type: String,
      enum: ["system", "announcement"],
      default: "system",
      required: true,
    },
    category: {
      type: String,
      enum: [
        "ticket",
        "assignment",
        "ticket_status",
        "profile",
        "email",
        "access",
        "security",
        "ticket_decision",
        "announcement",
        "message",
        "general",
      ],
      default: "general",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    targetPath: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    relatedTicket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      default: null,
    },
    relatedConversationType: {
      type: String,
      enum: ["public", "internal", "private"],
      default: null,
    },
    relatedConversationId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    announcement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Announcement",
      default: null,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    senderName: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ announcement: 1 });

module.exports = mongoose.model("Notification", notificationSchema);
