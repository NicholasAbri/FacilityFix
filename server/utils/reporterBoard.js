function serializeReporterBoardTicket(ticket, currentReporterId) {
  const reporter = ticket.reporter && typeof ticket.reporter === "object"
    ? ticket.reporter
    : null;
  const reporterId = reporter?._id || ticket.reporter;

  return {
    id: ticket._id?.toString?.() || String(ticket._id || ""),
    ticketNumber: ticket.ticketNumber || "",
    location: ticket.location || "",
    description: ticket.description || "",
    urgency:
      ticket.urgency === "Routine"
        ? "Not urgent"
        : ticket.urgency === "Urgent or safety concern"
          ? "Urgent"
          : ticket.urgency || "Not urgent",
    status: ticket.status || "Submitted",
    createdAt: ticket.createdAt || null,
    updatedAt: ticket.updatedAt || ticket.createdAt || null,
    reporterName: reporter?.name || "Former Reporter",
    isOwnTicket:
      Boolean(reporterId) &&
      reporterId.toString() === currentReporterId.toString(),
  };
}

module.exports = { serializeReporterBoardTicket };
