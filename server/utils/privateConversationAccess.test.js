const test = require("node:test");
const assert = require("node:assert/strict");

const { canAccessPrivateConversation } = require("./privateConversationAccess");

const reporterId = "64b000000000000000000001";
const anotherReporterId = "64b000000000000000000002";

const conversation = { reporter: reporterId };

test("the Reporter who opened a private conversation can access it", () => {
  assert.equal(
    canAccessPrivateConversation(conversation, {
      _id: reporterId,
      role: "reporter",
    }),
    true,
  );
});

test("another Reporter cannot access the private conversation", () => {
  assert.equal(
    canAccessPrivateConversation(conversation, {
      _id: anotherReporterId,
      role: "reporter",
    }),
    false,
  );
});

test("an active Manager role can access a private conversation", () => {
  assert.equal(
    canAccessPrivateConversation(conversation, {
      _id: anotherReporterId,
      role: "manager",
    }),
    true,
  );
});

test("a Repairer cannot access a private Reporter-Manager conversation", () => {
  assert.equal(
    canAccessPrivateConversation(conversation, {
      _id: anotherReporterId,
      role: "repairer",
    }),
    false,
  );
});

test("missing conversation or user is denied", () => {
  assert.equal(canAccessPrivateConversation(null, { _id: reporterId, role: "reporter" }), false);
  assert.equal(canAccessPrivateConversation(conversation, null), false);
});
