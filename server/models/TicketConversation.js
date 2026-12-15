const mongoose = require("mongoose");

const readStateSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    lastReadAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false },
);

const ticketConversationSchema = new mongoose.Schema(
  {
    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["public", "internal"],
      required: true,
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
    lastMessageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TicketMessage",
      default: null,
    },
    lastMessagePreview: {
      type: String,
      default: "",
      maxlength: 180,
    },
    lastMessageSender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    readStates: {
      type: [readStateSchema],
      default: [],
    },
  },
  { timestamps: true },
);

ticketConversationSchema.index({ ticket: 1, type: 1 }, { unique: true });
ticketConversationSchema.index({ lastMessageAt: -1 });
ticketConversationSchema.index({ lastMessageAt: -1, updatedAt: -1 });
ticketConversationSchema.index({ ticket: 1, lastMessageAt: -1, updatedAt: -1 });

module.exports = mongoose.model("TicketConversation", ticketConversationSchema);
