function emailDeliveryConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

async function sendVerificationEmail(to, verificationUrl) {
  if (!emailDeliveryConfigured()) {
    const error = new Error("Email delivery is not configured.");
    error.code = "EMAIL_NOT_CONFIGURED";
    throw error;
  }

  const from = process.env.EMAIL_FROM.trim();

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

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,sans-serif;color:#1c1917;">
    <main style="max-width:560px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e7e5e4;border-radius:14px;">
      <h1 style="margin:0 0 12px;font-size:22px;">Verify your new email</h1>
      <p style="line-height:1.6;">A request was made to change the email address on your FacilityFix account.</p>
      <p style="margin:24px 0;">
        <a href="${verificationUrl}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:700;">Verify email address</a>
      </p>
      <p style="font-size:13px;line-height:1.6;color:#57534e;">This link expires in 30 minutes. Your current email remains active until verification is complete.</p>
      <p style="font-size:13px;line-height:1.6;color:#57534e;">If you did not request this change, ignore this message.</p>
    </main>
  </body>
</html>`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Verify your FacilityFix email address",
      text,
      html,
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error("The email provider could not send the verification email.");
    error.code = "EMAIL_SEND_FAILED";
    error.providerStatus = response.status;
    error.providerName = result.name || result.message || "Provider error";
    throw error;
  }

  return result;
}

module.exports = {
  emailDeliveryConfigured,
  sendVerificationEmail,
};
