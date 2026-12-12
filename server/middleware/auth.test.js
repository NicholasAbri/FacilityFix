const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const Session = require("../models/Session");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const { requireAuth, requireRole } = require("./auth");

const TEST_SECRET = "facilityfix-auth-middleware-test-secret";
const USER_ID = "507f1f77bcf86cd799439011";
const SESSION_ID = "device-session-test-000000000001";
const ORIGINAL_SECRET = process.env.JWT_SECRET;

process.env.JWT_SECRET = TEST_SECRET;

function makeToken(claims = {}) {
  return jwt.sign(
    {
      sub: USER_ID,
      tokenVersion: 0,
      sid: SESSION_ID,
      ...claims,
    },
    TEST_SECRET,
    { expiresIn: "5m" },
  );
}

function replaceMethod(target, method, implementation) {
  const original = target[method];
  target[method] = implementation;
  return () => {
    target[method] = original;
  };
}

async function runAuthentication({
  authorization = `Bearer ${makeToken()}`,
  user = {
    _id: USER_ID,
    email: "manager@example.test",
    role: "manager",
    name: "Facility Manager",
    isActive: true,
    tokenVersion: 0,
  },
  session = {
    _id: "session-record",
    user: USER_ID,
    sessionId: SESSION_ID,
    tokenVersion: 0,
    revokedAt: null,
    idleExpiresAt: new Date(Date.now() + 60_000),
  },
  reporterAuthorization = { _id: "reporter-authorization" },
  repairerAuthorization = { _id: "repairer-authorization" },
} = {}) {
  const state = {
    sessionFilter: null,
    reporterFilter: null,
    repairerFilter: null,
  };

  const restore = [
    replaceMethod(User, "findById", async () => user),
    replaceMethod(Session, "findOne", async (filter) => {
      state.sessionFilter = filter;
      return session;
    }),
    replaceMethod(ReporterAuthorization, "findOne", async (filter) => {
      state.reporterFilter = filter;
      return reporterAuthorization;
    }),
    replaceMethod(RepairerAuthorization, "findOne", async (filter) => {
      state.repairerFilter = filter;
      return repairerAuthorization;
    }),
  ];

  const req = {
    headers: authorization ? { authorization } : {},
    user: undefined,
    sessionRecord: undefined,
  };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  try {
    await requireAuth(req, res, () => {
      nextCalled = true;
    });
  } finally {
    for (const restoreMethod of restore.reverse()) restoreMethod();
  }

  return { req, res, nextCalled, state, session };
}

test("requires a Bearer token and rejects invalid tokens", async () => {
  const missing = await runAuthentication({ authorization: null });
  assert.equal(missing.res.statusCode, 401);
  assert.equal(missing.nextCalled, false);

  const invalid = await runAuthentication({ authorization: "Bearer invalid-token" });
  assert.equal(invalid.res.statusCode, 401);
  assert.equal(invalid.nextCalled, false);
});

test("rejects unavailable or inactive user accounts", async () => {
  const missing = await runAuthentication({ user: null });
  assert.equal(missing.res.statusCode, 401);

  const inactive = await runAuthentication({
    user: {
      _id: USER_ID,
      isActive: false,
      tokenVersion: 0,
      role: "manager",
    },
  });
  assert.equal(inactive.res.statusCode, 401);
});

test("rejects tokens with an outdated token version", async () => {
  const result = await runAuthentication({
    user: {
      _id: USER_ID,
      email: "manager@example.test",
      role: "manager",
      isActive: true,
      tokenVersion: 2,
    },
    authorization: `Bearer ${makeToken({ tokenVersion: 1 })}`,
  });

  assert.equal(result.res.statusCode, 401);
  assert.equal(result.nextCalled, false);
  assert.equal(result.state.sessionFilter, null);
});

test("requires a device session ID and an active session record", async () => {
  const legacy = await runAuthentication({
    authorization: `Bearer ${makeToken({ sid: undefined })}`,
  });
  assert.equal(legacy.res.statusCode, 401);
  assert.equal(legacy.state.sessionFilter, null);

  const inactiveSession = await runAuthentication({ session: null });
  assert.equal(inactiveSession.res.statusCode, 401);
  assert.equal(inactiveSession.nextCalled, false);
  assert.equal(inactiveSession.state.sessionFilter.user, USER_ID);
  assert.equal(inactiveSession.state.sessionFilter.sessionId, SESSION_ID);
  assert.equal(inactiveSession.state.sessionFilter.revokedAt, null);
  assert.ok(inactiveSession.state.sessionFilter.idleExpiresAt.$gt instanceof Date);
});

test("requires an active Reporter authorization on every request", async () => {
  const result = await runAuthentication({
    user: {
      _id: USER_ID,
      email: "reporter@example.test",
      role: "reporter",
      isActive: true,
      tokenVersion: 0,
    },
    reporterAuthorization: null,
  });

  assert.equal(result.res.statusCode, 403);
  assert.equal(result.nextCalled, false);
  assert.deepEqual(result.state.reporterFilter, {
    email: "reporter@example.test",
    registeredUser: USER_ID,
    isActive: true,
  });
});

test("requires an active Repairer authorization on every request", async () => {
  const result = await runAuthentication({
    user: {
      _id: USER_ID,
      email: "repairer@example.test",
      role: "repairer",
      isActive: true,
      tokenVersion: 0,
    },
    repairerAuthorization: null,
  });

  assert.equal(result.res.statusCode, 403);
  assert.equal(result.nextCalled, false);
  assert.deepEqual(result.state.repairerFilter, {
    email: "repairer@example.test",
    registeredUser: USER_ID,
    isActive: true,
  });
});

test("attaches the authenticated user and current device session", async () => {
  const user = {
    _id: USER_ID,
    email: "manager@example.test",
    role: "manager",
    isActive: true,
    tokenVersion: 0,
  };
  const result = await runAuthentication({ user });

  assert.equal(result.res.statusCode, 200);
  assert.equal(result.nextCalled, true);
  assert.equal(result.req.user, user);
  assert.equal(result.req.sessionRecord, result.session);
});

test("role middleware denies users outside the allowed roles", () => {
  const req = { user: { role: "reporter" } };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  requireRole("manager")(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test.after(() => {
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  }
});
