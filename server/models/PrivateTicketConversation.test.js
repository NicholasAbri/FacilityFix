const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const PrivateTicketConversation = require("./PrivateTicketConversation");

const validConversation = () => ({
  ticket: new mongoose.Types.ObjectId(),
  reporter: new mongoose.Types.ObjectId(),
});

test("private ticket conversation requires a ticket and its Reporter", async () => {
  const conversation = new PrivateTicketConversation(validConversation());
  await assert.doesNotReject(conversation.validate());

  const missingTicket = new PrivateTicketConversation({
    reporter: new mongoose.Types.ObjectId(),
  });
  await assert.rejects(missingTicket.validate(), (error) =>
    Boolean(error.errors.ticket),
  );

  const missingReporter = new PrivateTicketConversation({
    ticket: new mongoose.Types.ObjectId(),
  });
  await assert.rejects(missingReporter.validate(), (error) =>
    Boolean(error.errors.reporter),
  );
});

test("private ticket conversation read states require a user", async () => {
  const conversation = new PrivateTicketConversation({
    ...validConversation(),
    readStates: [{ lastReadAt: new Date() }],
  });

  await assert.rejects(conversation.validate(), (error) =>
    Boolean(error.errors["readStates.0.user"]),
  );
});

test("private ticket conversation preview is limited to 180 characters", async () => {
  const conversation = new PrivateTicketConversation({
    ...validConversation(),
    lastMessagePreview: "x".repeat(181),
  });

  await assert.rejects(conversation.validate(), (error) =>
    Boolean(error.errors.lastMessagePreview),
  );
});
