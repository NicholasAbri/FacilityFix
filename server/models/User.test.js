const test = require("node:test");
const assert = require("node:assert/strict");

const User = require("./User");

function makeUser(preferences) {
  return new User({
    name: "Test User",
    email: "user@example.test",
    passwordHash: "test-hash",
    role: "reporter",
    ...(preferences === undefined ? {} : { preferences }),
  });
}

test("existing and new accounts default to System appearance", () => {
  const user = makeUser();

  assert.equal(user.preferences.appearance, "system");
});

test("account appearance preference accepts Light, Dark and System", async () => {
  for (const appearance of ["light", "dark", "system"]) {
    const user = makeUser({ appearance });
    await assert.doesNotReject(user.validate());
    assert.equal(user.preferences.appearance, appearance);
  }
});

test("account appearance preference rejects unsupported values", async () => {
  const user = makeUser({ appearance: "neon" });

  await assert.rejects(user.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors["preferences.appearance"]);
    return true;
  });
});
test("new accounts have no role-specific start page override by default", () => {
  const user = makeUser();

  assert.equal(user.preferences.defaultWorkspace, "");
});

test("account default workspace accepts the supported role destinations", async () => {
  const destinations = [
    "manager-overview",
    "manager-new-tickets",
    "manager-all-tickets",
    "reporter-overview",
    "reporter-new-ticket",
    "reporter-my-tickets",
    "repairer-overview",
    "repairer-assigned-jobs",
    "repairer-work-history",
  ];

  for (const defaultWorkspace of destinations) {
    const user = makeUser({ defaultWorkspace });
    await assert.doesNotReject(user.validate());
    assert.equal(user.preferences.defaultWorkspace, defaultWorkspace);
  }
});

test("account default workspace rejects unknown destinations", async () => {
  const user = makeUser({ defaultWorkspace: "manager-secret-admin-page" });

  await assert.rejects(user.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors["preferences.defaultWorkspace"]);
    return true;
  });
});


test("Inbox preferences default to Notifications, enabled categories and automatic reading", () => {
  const user = makeUser();

  assert.equal(user.preferences.inbox.defaultView, "notifications");
  assert.equal(user.preferences.inbox.notificationCategories.ticketUpdates, true);
  assert.equal(user.preferences.inbox.notificationCategories.messages, true);
  assert.equal(user.preferences.inbox.notificationCategories.profileUpdates, true);
  assert.equal(user.preferences.inbox.notificationCategories.announcements, true);
  assert.equal(user.preferences.inbox.notificationCategories.general, true);
  assert.equal(user.preferences.inbox.markMessagesReadOnOpen, true);
  assert.equal(user.preferences.inbox.markNotificationsReadOnOpen, true);
});

test("Inbox preferences accept Messages as the default and user-selected read controls", async () => {
  const user = makeUser({
    inbox: {
      defaultView: "messages",
      notificationCategories: {
        messages: false,
        announcements: false,
      },
      markMessagesReadOnOpen: false,
      markNotificationsReadOnOpen: false,
    },
  });

  await assert.doesNotReject(user.validate());
  assert.equal(user.preferences.inbox.defaultView, "messages");
  assert.equal(user.preferences.inbox.notificationCategories.messages, false);
  assert.equal(user.preferences.inbox.notificationCategories.announcements, false);
  assert.equal(user.preferences.inbox.markMessagesReadOnOpen, false);
  assert.equal(user.preferences.inbox.markNotificationsReadOnOpen, false);
});

test("Inbox preferences reject unsupported default views", async () => {
  const user = makeUser({
    inbox: {
      defaultView: "private",
    },
  });

  await assert.rejects(user.validate(), (error) =>
    Boolean(error.errors["preferences.inbox.defaultView"]),
  );
});
