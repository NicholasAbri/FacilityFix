const test = require("node:test");
const assert = require("node:assert/strict");

const {
  sendTicketSubmittedEmail,
  sendTicketAssignedEmail,
  sendTicketResolvedEmail,
  deliverTicketEmailSafely,
} = require("./ticketEmails");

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

function configureEmail(t) {
  preserveEnvironment(t, ["RESEND_API_KEY", "EMAIL_FROM", "CLIENT_URL"]);
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.EMAIL_FROM = "FacilityFix <notices@example.test>";
  process.env.CLIENT_URL = "http://localhost:5173";
}

test("ticket-submitted email includes reporter, ticket details and My Tickets link", async (t) => {
  configureEmail(t);

  let payload;
  mockFetch(t, async (_url, options) => {
    payload = JSON.parse(options.body);

    return {
      ok: true,
      json: async () => ({ id: "submitted_test_123" }),
    };
  });

  await sendTicketSubmittedEmail({
    to: "reporter@example.test",
    reporterName: "Alex Reporter",
    ticket: {
      ticketNumber: "#FFX-26-000001",
      location: "Block A",
      urgency: "Urgent",
      description: "The lift is not working.",
    },
    idempotencyKey: "ticket-submitted:abc123",
  });

  assert.deepEqual(payload.to, ["reporter@example.test"]);
  assert.equal(payload.subject, "FacilityFix received your ticket #FFX-26-000001");
  assert.ok(payload.text.includes("Alex Reporter"));
  assert.ok(payload.text.includes("Block A"));
  assert.ok(payload.html.includes("http://localhost:5173/report/tickets"));
});

test("assignment email escapes user content and includes manager instructions", async (t) => {
  configureEmail(t);

  let payload;
  mockFetch(t, async (_url, options) => {
    payload = JSON.parse(options.body);

    return {
      ok: true,
      json: async () => ({ id: "assigned_test_123" }),
    };
  });

  await sendTicketAssignedEmail({
    to: "repairer@example.test",
    repairerName: "<Repairer>",
    ticket: {
      ticketNumber: "#FFX-26-000002",
      location: '<img src=x onerror="bad()">',
      urgency: "Needs attention soon",
      description: "<script>alert(1)</script>",
    },
    assignmentNotes: "<b>Check the wiring</b>",
    idempotencyKey: "ticket-assigned:abc123:123",
  });

  assert.deepEqual(payload.to, ["repairer@example.test"]);
  assert.ok(payload.html.includes("&lt;Repairer&gt;"));
  assert.ok(payload.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(payload.html.includes("&lt;b&gt;Check the wiring&lt;/b&gt;"));
  assert.doesNotMatch(payload.html, /<script|<img|<b>/i);
  assert.ok(payload.html.includes("http://localhost:5173/repairer/jobs"));
});

test("resolved email omits a link when CLIENT_URL is not configured", async (t) => {
  configureEmail(t);
  delete process.env.CLIENT_URL;

  let payload;
  mockFetch(t, async (_url, options) => {
    payload = JSON.parse(options.body);

    return {
      ok: true,
      json: async () => ({ id: "resolved_test_123" }),
    };
  });

  await sendTicketResolvedEmail({
    to: "reporter@example.test",
    reporterName: "Alex Reporter",
    ticket: {
      ticketNumber: "#FFX-26-000003",
      location: "Main office",
      urgency: "Not urgent",
      description: "A door handle was loose.",
    },
    idempotencyKey: "ticket-resolved:abc123:456",
  });

  assert.ok(payload.text.includes("marked your maintenance ticket as resolved"));
  assert.doesNotMatch(payload.html, /href=/i);
  assert.doesNotMatch(payload.text, /localhost|facilityfix-app\.vercel\.app/i);
});

test("safe delivery helper absorbs email failures and reports failure", async (t) => {
  const previousConsoleError = console.error;
  console.error = () => {};
  t.after(() => {
    console.error = previousConsoleError;
  });

  const delivered = await deliverTicketEmailSafely(
    "ticket-submitted",
    "#FFX-26-000004",
    async () => {
      const error = new Error("Provider unavailable");
      error.code = "EMAIL_SEND_FAILED";
      throw error;
    },
  );

  assert.equal(delivered, false);
});
