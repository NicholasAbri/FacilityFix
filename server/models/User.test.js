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
