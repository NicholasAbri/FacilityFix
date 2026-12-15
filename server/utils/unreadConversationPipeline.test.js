const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildUnreadConversationPipeline,
} = require("./unreadConversationPipeline");

test("unread conversation pipeline scopes records to the requested user and base query", () => {
  const userId = "user-123";
  const baseMatch = { reporter: userId };
  const pipeline = buildUnreadConversationPipeline(userId, baseMatch);

  assert.equal(pipeline.length, 3);
  assert.deepEqual(pipeline[0].$match, {
    reporter: userId,
    lastMessageAt: { $ne: null },
    lastMessageSender: {
      $exists: true,
      $nin: [null, userId],
    },
  });
});

test("unread conversation pipeline selects only the signed-in user's read state", () => {
  const pipeline = buildUnreadConversationPipeline("user-123");

  assert.deepEqual(
    pipeline[1].$addFields._viewerReadState.$arrayElemAt[0].$filter.cond,
    { $eq: ["$$readState.user", "user-123"] },
  );
  assert.deepEqual(
    pipeline[1].$addFields._viewerReadState.$arrayElemAt[0].$filter.input,
    { $ifNull: ["$readStates", []] },
  );
});

test("unread conversation pipeline treats missing read state as unread and compares message time", () => {
  const pipeline = buildUnreadConversationPipeline("user-123");
  const expression = pipeline[2].$match.$expr.$or;

  assert.deepEqual(expression[0], {
    $eq: [
      { $ifNull: ["$_viewerReadState.lastReadAt", null] },
      null,
    ],
  });
  assert.deepEqual(expression[1], {
    $gt: ["$lastMessageAt", "$_viewerReadState.lastReadAt"],
  });
});

test("unread conversation pipeline requires a user ID", () => {
  assert.throws(
    () => buildUnreadConversationPipeline(null),
    /A user ID is required/,
  );
});
