const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const TicketMessage = require("./TicketMessage");

const validMessage = () => ({
  conversation: new mongoose.Types.ObjectId(),
  ticket: new mongoose.Types.ObjectId(),
  type: "public",
  sender: new mongoose.Types.ObjectId(),
  senderName: "Test Reporter",
  senderRole: "reporter",
  body: "The maintenance issue is still present.",
});

test("ticket message accepts a valid shared message", async () => {
  const message = new TicketMessage(validMessage());
  await assert.doesNotReject(message.validate());
});

test("ticket message accepts a valid internal message", async () => {
  const message = new TicketMessage({
    ...validMessage(),
    type: "internal",
    senderRole: "repairer",
  });
  await assert.doesNotReject(message.validate());
});

test("ticket message requires a conversation, ticket and sender", async () => {
  const message = new TicketMessage({
    body: "A message",
    senderName: "Test",
    senderRole: "manager",
    type: "public",
  });

  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.conversation && error.errors.ticket && error.errors.sender),
  );
});

test("ticket message rejects unsupported conversation types", async () => {
  const message = new TicketMessage({
    ...validMessage(),
    type: "private",
  });
  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.type),
  );
});

test("ticket message rejects unsupported sender roles", async () => {
  const message = new TicketMessage({
    ...validMessage(),
    senderRole: "visitor",
  });
  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.senderRole),
  );
});

test("ticket message body is required", async () => {
  const message = new TicketMessage({
    ...validMessage(),
    body: "   ",
  });
  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.body),
  );
});

test("ticket message body cannot exceed 4,000 characters", async () => {
  const message = new TicketMessage({
    ...validMessage(),
    body: "x".repeat(4001),
  });
  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.body),
  );
});

test("ticket message sender name is required", async () => {
  const message = new TicketMessage({
    ...validMessage(),
    senderName: "",
  });
  await assert.rejects(message.validate(), (error) =>
    Boolean(error.errors.senderName),
  );
});
