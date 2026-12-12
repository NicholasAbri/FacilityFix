const { sendEmail } = require("./email");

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

function getClientPageUrl(path) {
  const configuredClientUrl = process.env.CLIENT_URL?.trim();

  if (!configuredClientUrl) {
    return "";
  }

  try {
    const baseUrl = configuredClientUrl.replace(/\/+$/, "") + "/";
    const pageUrl = new URL(path.replace(/^\/+/, ""), baseUrl);

    if (!["http:", "https:"].includes(pageUrl.protocol)) {
      return "";
    }

    return pageUrl.toString();
  } catch {
    return "";
  }
}

function buildTicketEmail({
  heading,
  greetingName,
  introduction,
  ticket,
  additionalRows = [],
  actionLabel,
  actionPath,
}) {
  const details = [
    { label: "Ticket number", value: ticket.ticketNumber },
    { label: "Location", value: ticket.location },
    { label: "Urgency", value: ticket.urgency },
    { label: "Description", value: ticket.description },
    ...additionalRows,
  ];

  const safeName = escapeHtml(greetingName || "there");
  const safeHeading = escapeHtml(heading);
  const safeIntroduction = escapeHtml(introduction);
  const htmlRows = details
    .filter((row) => row.value !== undefined && row.value !== null && String(row.value).trim())
    .map((row) => {
      const safeValue = escapeHtml(row.value).replace(/\r?\n/g, "<br>");
      return '<tr>' +
        '<th align="left" valign="top" style="padding:10px 12px;border-bottom:1px solid #eee7df;color:#6b625a;font-size:13px;font-weight:600;">' +
        escapeHtml(row.label) +
        '</th>' +
        '<td valign="top" style="padding:10px 12px;border-bottom:1px solid #eee7df;color:#2b211b;font-size:14px;line-height:1.5;">' +
        safeValue +
        '</td></tr>';
    })
    .join("");

  const pageUrl = getClientPageUrl(actionPath);
  const safePageUrl = pageUrl ? escapeHtml(pageUrl) : "";
  const actionHtml = pageUrl
    ? '<p style="margin:26px 0 8px;">' +
      '<a href="' + safePageUrl + '" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:700;">' +
      escapeHtml(actionLabel) +
      '</a></p>'
    : "";
  const actionText = pageUrl ? "\n" + actionLabel + ": " + pageUrl : "";

  const textDetails = details
    .filter((row) => row.value !== undefined && row.value !== null && String(row.value).trim())
    .map((row) => row.label + ": " + String(row.value))
    .join("\n");

  const text = [
    "FacilityFix",
    "",
    "Hello " + (greetingName || "there") + ",",
    "",
    introduction,
    "",
    textDetails,
    actionText,
    "",
    "Thank you,",
    "FacilityFix",
  ].join("\n");

  const html = '<!doctype html>' +
    '<html lang="en"><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,sans-serif;color:#2b211b;">' +
    '<main style="max-width:600px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e7e0d8;border-radius:14px;">' +
    '<p style="margin:0 0 22px;color:#ea580c;font-size:13px;font-weight:700;letter-spacing:1px;">FACILITYFIX</p>' +
    '<h1 style="margin:0 0 16px;font-size:23px;line-height:1.3;color:#2b211b;">' + safeHeading + '</h1>' +
    '<p style="margin:0 0 12px;font-size:15px;">Hello ' + safeName + ',</p>' +
    '<p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#51463e;">' + safeIntroduction + '</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;background:#fffdfa;">' +
    htmlRows +
    '</table>' +
    actionHtml +
    '<p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#756b63;">Thank you,<br>FacilityFix</p>' +
    '</main></body></html>';

  return { text, html };
}

async function sendTicketSubmittedEmail({
  to,
  reporterName,
  ticket,
  idempotencyKey,
}) {
  const content = buildTicketEmail({
    heading: "We've received your maintenance ticket",
    greetingName: reporterName,
    introduction: "Your maintenance ticket has been submitted successfully. You can use the ticket details below to follow its progress.",
    ticket,
    actionLabel: "View My Tickets",
    actionPath: "/report/tickets",
  });

  return sendEmail({
    to,
    subject: "FacilityFix received your ticket " + ticket.ticketNumber,
    ...content,
    idempotencyKey,
  });
}

async function sendTicketAssignedEmail({
  to,
  repairerName,
  ticket,
  assignmentNotes,
  idempotencyKey,
}) {
  const additionalRows = assignmentNotes
    ? [{ label: "Manager's instructions", value: assignmentNotes }]
    : [];

  const content = buildTicketEmail({
    heading: "A maintenance job has been assigned to you",
    greetingName: repairerName,
    introduction: "A new maintenance job has been assigned to your workload. Review the details and acknowledge the assignment in FacilityFix.",
    ticket,
    additionalRows,
    actionLabel: "Open Assigned Jobs",
    actionPath: "/repairer/jobs",
  });

  return sendEmail({
    to,
    subject: "FacilityFix job assigned: " + ticket.ticketNumber,
    ...content,
    idempotencyKey,
  });
}

async function sendTicketResolvedEmail({
  to,
  reporterName,
  ticket,
  idempotencyKey,
}) {
  const content = buildTicketEmail({
    heading: "Your maintenance ticket has been resolved",
    greetingName: reporterName,
    introduction: "The Facility Manager has reviewed the completed work and marked your maintenance ticket as resolved.",
    ticket,
    actionLabel: "View My Tickets",
    actionPath: "/report/tickets",
  });

  return sendEmail({
    to,
    subject: "FacilityFix ticket resolved: " + ticket.ticketNumber,
    ...content,
    idempotencyKey,
  });
}

async function deliverTicketEmailSafely(eventName, ticketNumber, send) {
  try {
    await send();
    return true;
  } catch (error) {
    console.error(
      "[FacilityFix email] " + eventName + " delivery failed for " + ticketNumber + ".",
      {
        code: error.code || "EMAIL_SEND_FAILED",
        providerStatus: error.providerStatus || null,
      },
    );

    return false;
  }
}

module.exports = {
  sendTicketSubmittedEmail,
  sendTicketAssignedEmail,
  sendTicketResolvedEmail,
  deliverTicketEmailSafely,
};
