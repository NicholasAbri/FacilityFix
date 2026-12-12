function emailDeliveryConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
    process.env.EMAIL_FROM?.trim()
  );
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

async function sendEmail({
  to,
  subject,
  text,
  html,
  idempotencyKey,
}) {
  if (!emailDeliveryConfigured()) {
    const error = new Error("Email delivery is not configured.");
    error.code = "EMAIL_NOT_CONFIGURED";
    throw error;
  }

  const recipients = Array.isArray(to) ? to : [to];

  if (
    recipients.length === 0 ||
    recipients.some((recipient) => typeof recipient !== "string" || !recipient.trim())
  ) {
    const error = new Error("A valid email recipient is required.");
    error.code = "EMAIL_INVALID_RECIPIENT";
    throw error;
  }

  if (
    typeof subject !== "string" ||
    !subject.trim() ||
    typeof text !== "string" ||
    typeof html !== "string"
  ) {
    const error = new Error("A subject, plain-text body and HTML body are required.");
    error.code = "EMAIL_INVALID_CONTENT";
    throw error;
  }

  const headers = {
    Authorization: "Bearer " + process.env.RESEND_API_KEY.trim(),
    "Content-Type": "application/json",
  };

  if (idempotencyKey !== undefined && idempotencyKey !== null) {
    const key = String(idempotencyKey).trim();

    if (!key || key.length > 256) {
      const error = new Error("The email idempotency key must contain 1 to 256 characters.");
      error.code = "EMAIL_INVALID_IDEMPOTENCY_KEY";
      throw error;
    }

    headers["Idempotency-Key"] = key;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: process.env.EMAIL_FROM.trim(),
      to: recipients.map((recipient) => recipient.trim()),
      subject: subject.trim(),
      text,
      html,
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error("The email provider could not send the email.");
    error.code = "EMAIL_SEND_FAILED";
    error.providerStatus = response.status;
    error.providerName = result.name || result.message || "Provider error";
    throw error;
  }

  return result;
}

async function sendVerificationEmail(to, verificationUrl) {
  const safeVerificationUrl = escapeHtml(verificationUrl);

  const text = [
    "FacilityFix email address verification",
    "",
    "A request was made to change the email address on your FacilityFix account.",
    "To confirm this address, open the link below:",
    verificationUrl,
    "",
    "This link expires in 30 minutes.",
    "If you did not request this change, you can ignore this email. Your current email address will remain active.",
  ].join("\n");

  const html = '<!doctype html>' +
    '<html lang="en">' +
    '<body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,sans-serif;color:#1c1917;">' +
    '<main style="max-width:560px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e7e5e4;border-radius:14px;">' +
    '<h1 style="margin:0 0 12px;font-size:22px;">Verify your new email</h1>' +
    '<p style="line-height:1.6;">A request was made to change the email address on your FacilityFix account.</p>' +
    '<p style="margin:24px 0;">' +
    '<a href="' + safeVerificationUrl + '" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:700;">Verify email address</a>' +
    '</p>' +
    '<p style="font-size:13px;line-height:1.6;color:#57534e;">This link expires in 30 minutes. Your current email remains active until verification is complete.</p>' +
    '<p style="font-size:13px;line-height:1.6;color:#57534e;">If you did not request this change, ignore this message.</p>' +
    '</main></body></html>';

  return sendEmail({
    to,
    subject: "Verify your FacilityFix email address",
    text,
    html,
  });
}

module.exports = {
  emailDeliveryConfigured,
  sendEmail,
  sendVerificationEmail,
};
