const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isNotificationEnabled,
} = require("./notificationPreferences");

test("ticket, assignment and status notifications share the ticket-updates preference", () => {
  const preferences = {
    inbox: { notificationCategories: { ticketUpdates: false } },
  };

  assert.equal(isNotificationEnabled("ticket", preferences), false);
  assert.equal(isNotificationEnabled("assignment", preferences), false);
  assert.equal(isNotificationEnabled("ticket_status", preferences), false);
});

test("message notifications use the messages preference", () => {
  assert.equal(
    isNotificationEnabled("message", {
      inbox: { notificationCategories: { messages: false } },
    }),
    false,
  );
});

test("profile notifications use the profile-updates preference", () => {
  assert.equal(
    isNotificationEnabled("profile", {
      inbox: { notificationCategories: { profileUpdates: false } },
    }),
    false,
  );
});

test("announcement notifications use the announcements preference", () => {
  assert.equal(
    isNotificationEnabled("announcement", {
      inbox: { notificationCategories: { announcements: false } },
    }),
    false,
  );
});

test("general notifications use the general preference", () => {
  assert.equal(
    isNotificationEnabled("general", {
      inbox: { notificationCategories: { general: false } },
    }),
    false,
  );
});

test("account-access and email-verification notices cannot be disabled", () => {
  const preferences = {
    inbox: {
      notificationCategories: {
        access: false,
        email: false,
      },
    },
  };

  assert.equal(isNotificationEnabled("access", preferences), true);
  assert.equal(isNotificationEnabled("email", preferences), true);
});

test("missing preferences keep optional notifications enabled by default", () => {
  assert.equal(isNotificationEnabled("message"), true);
  assert.equal(isNotificationEnabled("announcement", {}), true);
});

test("unknown notification categories remain enabled by default", () => {
  assert.equal(isNotificationEnabled("unknown_category", {}), true);
});


test("security notifications cannot be disabled", () => {
  assert.equal(
    isNotificationEnabled("security", {
      inbox: { notificationCategories: { security: false } },
    }),
    true,
  );
});


test("ticket decision notifications cannot be disabled by optional ticket-update preferences", () => {
  assert.equal(
    isNotificationEnabled("ticket_decision", {
      inbox: { notificationCategories: { ticketUpdates: false } },
    }),
    true,
  );
});
