const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const TicketConversation = require("./TicketConversation");

const validConversation = () => ({
  ticket: new mongoose.Types.ObjectId(),
  type: "public",
});

test("ticket conversation accepts a valid public thread", async () => {
  const conversation = new TicketConversation(validConversation());
  await assert.doesNotReject(conversation.validate());
});

test("ticket conversation accepts a valid internal thread", async () => {
  const conversation = new TicketConversation({
    ...validConversation(),
    type: "internal",
  });
  await assert.doesNotReject(conversation.validate());
});

test("ticket conversation requires a ticket", async () => {
  const conversation = new TicketConversation({ type: "public" });
  await assert.rejects(conversation.validate(), (error) =>
    Boolean(error.errors.ticket),
  );
});

test("ticket conversation rejects an unsupported type", async () => {
  const conversation = new TicketConversation({
    ...validConversation(),
    type: "private",
  });
  await assert.rejects(conversation.validate(), (error) =>
    Boolean(error.errors.type),
  );
});

test("ticket conversation last message preview is limited to 180 characters", async () => {
  const conversation = new TicketConversation({
    ...validConversation(),
    lastMessagePreview: "x".repeat(181),
  });
  await assert.rejects(conversation.validate(), (error) =>
    Boolean(error.errors.lastMessagePreview),
  );
});

test("ticket conversation read states require a user", async () => {
  const conversation = new TicketConversation({
    ...validConversation(),
    readStates: [{ lastReadAt: new Date() }],
  });
  await assert.rejects(conversation.validate(), (error) =>
    Boolean(error.errors["readStates.0.user"]),
  );
});
