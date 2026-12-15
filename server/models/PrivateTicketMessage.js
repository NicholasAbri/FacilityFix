const mongoose = require("mongoose");

const privateTicketMessageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PrivateTicketConversation",
      required: true,
      index: true,
    },
    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    senderRole: {
      type: String,
      enum: ["manager", "reporter"],
      required: true,
    },
    body: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: "",
    },
  },
  { timestamps: true },
);

privateTicketMessageSchema.index({ conversation: 1, createdAt: 1 });

privateTicketMessageSchema.pre("validate", function () {
  if (!this.body?.trim()) {
    this.invalidate("body", "A private message or attachment is required.");
  }
});

module.exports = mongoose.model("PrivateTicketMessage", privateTicketMessageSchema);
