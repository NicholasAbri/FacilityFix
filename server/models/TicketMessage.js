const mongoose = require("mongoose");

const ticketMessageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TicketConversation",
      required: true,
      index: true,
    },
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
      enum: ["manager", "reporter", "repairer"],
      required: true,
    },
    body: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: "",
    },
    attachments: {
      type: [{
        publicId: { type: String, required: true, trim: true },
        resourceType: { type: String, enum: ["image", "raw"], required: true },
        format: { type: String, required: true, trim: true },
        mimeType: {
          type: String,
          enum: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
          required: true,
        },
        fileName: { type: String, required: true, trim: true, maxlength: 160 },
        sizeBytes: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
      }],
      default: [],
      validate: {
        validator: (attachments) => attachments.length <= 3,
        message: "A message cannot contain more than three attachments.",
      },
    },
  },
  { timestamps: true },
);

ticketMessageSchema.pre("validate", function () {
  if (!this.body?.trim() && !(this.attachments || []).length) {
    this.invalidate("body", "A message or attachment is required.");
  }
});

ticketMessageSchema.index({ conversation: 1, createdAt: 1 });

module.exports = mongoose.model("TicketMessage", ticketMessageSchema);
