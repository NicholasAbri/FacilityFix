const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const TEST_SECRET = "facilityfix-rate-limit-test-secret";
process.env.JWT_SECRET = TEST_SECRET;

const { apiRateLimitKey } = require("./security");

function requestWithAuthorization(authorization, ip = "192.0.2.10") {
  return {
    ip,
    get(header) {
      return header.toLowerCase() === "authorization"
        ? authorization
        : undefined;
    },
  };
}

test("arbitrary or invalid bearer tokens share the caller IP rate-limit bucket", () => {
  const first = apiRateLimitKey(
    requestWithAuthorization("Bearer not-a-valid-token"),
  );
  const second = apiRateLimitKey(
    requestWithAuthorization("Bearer completely-different-invalid-token"),
  );
  const noToken = apiRateLimitKey(requestWithAuthorization(""));

  assert.equal(first, second);
  assert.equal(first, noToken);
  assert.equal(first, "ip:192.0.2.10");
});

test("verified device sessions receive separate stable rate-limit buckets", () => {
  const firstToken = jwt.sign(
    { sub: "507f1f77bcf86cd799439011", sid: "session-device-one-0000000001", tokenVersion: 0 },
    TEST_SECRET,
    { expiresIn: "5m" },
  );
  const secondToken = jwt.sign(
    { sub: "507f1f77bcf86cd799439012", sid: "session-device-two-0000000002", tokenVersion: 0 },
    TEST_SECRET,
    { expiresIn: "5m" },
  );

  const firstKey = apiRateLimitKey(requestWithAuthorization(`Bearer ${firstToken}`));
  const repeatedFirstKey = apiRateLimitKey(requestWithAuthorization(`Bearer ${firstToken}`));
  const secondKey = apiRateLimitKey(requestWithAuthorization(`Bearer ${secondToken}`));

  assert.match(firstKey, /^session:[a-f0-9]{64}$/);
  assert.equal(firstKey, repeatedFirstKey);
  assert.notEqual(firstKey, secondKey);
});

test("expired and legacy tokens without device session IDs use the IP bucket", () => {
  const expiredToken = jwt.sign(
    { sub: "507f1f77bcf86cd799439011", sid: "session-expired-token-00000001" },
    TEST_SECRET,
    { expiresIn: -1 },
  );
  const legacyToken = jwt.sign(
    { sub: "507f1f77bcf86cd799439011", tokenVersion: 0 },
    TEST_SECRET,
  );

  const expiredKey = apiRateLimitKey(
    requestWithAuthorization(`Bearer ${expiredToken}`),
  );
  const legacyKey = apiRateLimitKey(
    requestWithAuthorization(`Bearer ${legacyToken}`),
  );

  assert.equal(expiredKey, "ip:192.0.2.10");
  assert.equal(legacyKey, "ip:192.0.2.10");
});
