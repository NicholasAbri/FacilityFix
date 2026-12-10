const test = require("node:test");
const assert = require("node:assert/strict");

const { sendEmail, sendVerificationEmail } = require("./email");

function preserveEnvironment(t, names) {
  const previous = {};

  for (const name of names) {
    previous[name] = process.env[name];
  }

  t.after(() => {
    for (const name of names) {
      if (previous[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = previous[name];
      }
    }
  });
}

function mockFetch(t, implementation) {
  const previousFetch = global.fetch;
  global.fetch = implementation;
  t.after(() => {
    global.fetch = previousFetch;
  });
}

test("sendEmail sends Resend payload and idempotency header", async (t) => {
  preserveEnvironment(t, ["RESEND_API_KEY", "EMAIL_FROM"]);
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.EMAIL_FROM = "FacilityFix <notices@example.test>";

  let capturedUrl;
  let capturedOptions;

  mockFetch(t, async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;

    return {
      ok: true,
      json: async () => ({ id: "email_test_123" }),
    };
  });

  const result = await sendEmail({
    to: "reporter@example.test",
    subject: "Ticket received",
    text: "Your ticket was received.",
    html: "<p>Your ticket was received.</p>",
    idempotencyKey: "ticket-submitted:ticket-123",
  });

  assert.equal(capturedUrl, "https://api.resend.com/emails");
  assert.equal(capturedOptions.method, "POST");
  assert.equal(capturedOptions.headers.Authorization, "Bearer re_test_key");
  assert.equal(
    capturedOptions.headers["Idempotency-Key"],
    "ticket-submitted:ticket-123",
  );

  const payload = JSON.parse(capturedOptions.body);
  assert.deepEqual(payload.to, ["reporter@example.test"]);
  assert.equal(payload.subject, "Ticket received");
  assert.equal(result.id, "email_test_123");
});

test("sendEmail rejects missing Resend configuration before making a request", async (t) => {
  preserveEnvironment(t, ["RESEND_API_KEY", "EMAIL_FROM"]);
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;

  mockFetch(t, async () => {
    assert.fail("Fetch must not run without Resend configuration.");
  });

  await assert.rejects(
    sendEmail({
      to: "reporter@example.test",
      subject: "Ticket received",
      text: "Body",
      html: "<p>Body</p>",
    }),
    { code: "EMAIL_NOT_CONFIGURED" },
  );
});

test("sendEmail reports provider failures without exposing credentials", async (t) => {
  preserveEnvironment(t, ["RESEND_API_KEY", "EMAIL_FROM"]);
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.EMAIL_FROM = "FacilityFix <notices@example.test>";

  mockFetch(t, async () => ({
    ok: false,
    status: 422,
    json: async () => ({ name: "validation_error", message: "Invalid recipient" }),
  }));

  await assert.rejects(
    sendEmail({
      to: "invalid",
      subject: "Ticket received",
      text: "Body",
      html: "<p>Body</p>",
    }),
    (error) => {
      assert.equal(error.code, "EMAIL_SEND_FAILED");
      assert.equal(error.providerStatus, 422);
      assert.doesNotMatch(error.message, /re_test_key/);
      return true;
    },
  );
});

test("existing verification emails still use the shared Resend service", async (t) => {
  preserveEnvironment(t, ["RESEND_API_KEY", "EMAIL_FROM"]);
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.EMAIL_FROM = "FacilityFix <notices@example.test>";

  let payload;

  mockFetch(t, async (_url, options) => {
    payload = JSON.parse(options.body);

    return {
      ok: true,
      json: async () => ({ id: "verification_test_123" }),
    };
  });

  await sendVerificationEmail(
    "user@example.test",
    "https://example.test/verify?token=abc&next=profile",
  );

  assert.equal(payload.subject, "Verify your FacilityFix email address");
  assert.ok(payload.text.includes("https://example.test/verify?token=abc&next=profile"));
  assert.ok(payload.html.includes("&amp;next=profile"));
});
