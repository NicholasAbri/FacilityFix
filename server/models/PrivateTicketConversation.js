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

const privateTicketConversationSchema = new mongoose.Schema(
  {
    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
      index: true,
    },
    // The Reporter who opened this private thread. The ticket may belong to
    // a different Reporter; this field keeps the discussion private to its author.
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
    lastMessageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PrivateTicketMessage",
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

privateTicketConversationSchema.index(
  { ticket: 1, reporter: 1 },
  { unique: true },
);
privateTicketConversationSchema.index({ reporter: 1, lastMessageAt: -1 });
privateTicketConversationSchema.index({ lastMessageAt: -1 });
privateTicketConversationSchema.index({ reporter: 1, lastMessageAt: -1, updatedAt: -1 });
privateTicketConversationSchema.index({ lastMessageAt: -1, updatedAt: -1 });

module.exports = mongoose.model(
  "PrivateTicketConversation",
  privateTicketConversationSchema,
);
