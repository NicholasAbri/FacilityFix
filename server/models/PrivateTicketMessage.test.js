const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const PrivateTicketMessage = require("./PrivateTicketMessage");

const validMessage = () => ({
  conversation: new mongoose.Types.ObjectId(),
  ticket: new mongoose.Types.ObjectId(),
  sender: new mongoose.Types.ObjectId(),
  senderName: "Facility Manager",
  senderRole: "manager",
  body: "I will review this maintenance report.",
});

test("private ticket message accepts a Reporter or Manager message", async () => {
  await assert.doesNotReject(new PrivateTicketMessage(validMessage()).validate());
  await assert.doesNotReject(
    new PrivateTicketMessage({
      ...validMessage(),
      senderRole: "reporter",
    }).validate(),
  );
});

test("private ticket message requires its conversation, ticket and sender", async () => {
  const message = new PrivateTicketMessage({
    body: "A message",
    senderName: "Test",
    senderRole: "manager",
  });

  await assert.rejects(message.validate(), (error) =>
    Boolean(
      error.errors.conversation &&
      error.errors.ticket &&
      error.errors.sender
    ),
  );
});

test("private ticket message requires text or an attachment", async () => {
  const message = new PrivateTicketMessage({
    ...validMessage(),
    body: "   ",
  });

  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.body),
  );
});

test("private ticket message accepts an attachment without text", async () => {
  const message = new PrivateTicketMessage({
    ...validMessage(),
    body: "",
    attachments: [{
      publicId: "facilityfix/message-attachments/private-test",
      resourceType: "image",
      format: "pdf",
      mimeType: "application/pdf",
      fileName: "invoice.pdf",
      sizeBytes: 2048,
    }],
  });

  await assert.doesNotReject(message.validate());
});

test("private ticket message rejects more than three attachments", async () => {
  const attachment = {
    publicId: "facilityfix/message-attachments/private-test",
    resourceType: "image",
    format: "jpg",
    mimeType: "image/jpeg",
    fileName: "photo.jpg",
    sizeBytes: 1024,
  };
  const message = new PrivateTicketMessage({
    ...validMessage(),
    attachments: [attachment, attachment, attachment, attachment],
  });

  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.attachments),
  );
});

test("private ticket message rejects Repairer senders", async () => {
  const message = new PrivateTicketMessage({
    ...validMessage(),
    senderRole: "repairer",
  });

  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.senderRole),
  );
});

test("private ticket message body cannot exceed 4,000 characters", async () => {
  const message = new PrivateTicketMessage({
    ...validMessage(),
    body: "x".repeat(4001),
  });

  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.body),
  );
});
