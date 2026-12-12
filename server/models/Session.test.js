const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Session = require("./Session");
const { SESSION_IDLE_TIMEOUT_MS } = require("../constants/session");

function makeSession(overrides = {}) {
  const now = new Date("2026-12-11T12:00:00.000Z");
  return new Session({
    user: new mongoose.Types.ObjectId(),
    sessionId: "f156cb11-0ca4-40f5-9c84-8b2b4a29a350",
    tokenVersion: 0,
    lastActivityAt: now,
    idleExpiresAt: new Date(now.getTime() + SESSION_IDLE_TIMEOUT_MS),
    ...overrides,
  });
}

test("accepts a valid device session", async () => {
  const session = makeSession();
  await assert.doesNotReject(session.validate());
  assert.equal(session.isActiveAt(new Date("2026-12-11T12:10:00.000Z")), true);
});

test("requires a user, session ID, token version and idle timestamps", async () => {
  const session = new Session({});
  await assert.rejects(session.validate(), (error) => {
    for (const field of ["user", "sessionId", "tokenVersion", "lastActivityAt", "idleExpiresAt"]) {
      assert.ok(error.errors[field], field);
    }
    return true;
  });
});

test("rejects an invalid token version", async () => {
  const session = makeSession({ tokenVersion: -1 });
  await assert.rejects(session.validate(), (error) => Boolean(error.errors.tokenVersion));
});

test("expired and revoked sessions are inactive", () => {
  const now = new Date("2026-12-11T12:30:00.000Z");
  const expired = makeSession({ idleExpiresAt: new Date("2026-12-11T12:29:59.999Z") });
  const revoked = makeSession({ revokedAt: new Date("2026-12-11T12:10:00.000Z") });

  assert.equal(expired.isActiveAt(now), false);
  assert.equal(revoked.isActiveAt(now), false);
});

test("extends an active session by exactly 30 minutes", () => {
  const now = new Date("2026-12-11T12:10:00.000Z");
  const session = makeSession();

  assert.equal(session.extendActivity(now), true);
  assert.equal(session.lastActivityAt.toISOString(), now.toISOString());
  assert.equal(
    session.idleExpiresAt.toISOString(),
    new Date(now.getTime() + SESSION_IDLE_TIMEOUT_MS).toISOString(),
  );
});

test("does not extend a session after it has expired", () => {
  const now = new Date("2026-12-11T12:30:00.000Z");
  const session = makeSession({ idleExpiresAt: new Date("2026-12-11T12:29:59.000Z") });
  const previousExpiry = session.idleExpiresAt.toISOString();

  assert.equal(session.extendActivity(now), false);
  assert.equal(session.idleExpiresAt.toISOString(), previousExpiry);
});

test("revokes only the current device session", () => {
  const user = new mongoose.Types.ObjectId();
  const currentDevice = makeSession({
    user,
    sessionId: "f156cb11-0ca4-40f5-9c84-8b2b4a29a350",
  });
  const otherDevice = makeSession({
    user,
    sessionId: "d2631e8e-e36b-4d96-a2bd-2f95d8c021a1",
  });
  const revokedAt = new Date("2026-12-11T12:05:00.000Z");

  assert.equal(currentDevice.revokeAt(revokedAt), true);
  assert.equal(currentDevice.revokedAt.toISOString(), revokedAt.toISOString());
  assert.equal(currentDevice.idleExpiresAt.toISOString(), revokedAt.toISOString());
  assert.equal(currentDevice.isActiveAt(revokedAt), false);
  assert.equal(otherDevice.isActiveAt(revokedAt), true);
  assert.equal(currentDevice.revokeAt(revokedAt), false);
});

test("does not revoke an already expired device session", () => {
  const revokedAt = new Date("2026-12-11T12:30:00.000Z");
  const expired = makeSession({
    idleExpiresAt: new Date("2026-12-11T12:29:59.000Z"),
  });

  assert.equal(expired.revokeAt(revokedAt), false);
  assert.equal(expired.revokedAt, null);
});
