const MAX_DECISION_REASON_LENGTH = 1000;

function normalizeDecisionReason(value) {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, message: "A reason is required for this action." };
  }

  const reason = value.trim();
  if (reason.length > MAX_DECISION_REASON_LENGTH) {
    return {
      ok: false,
      message: `The reason cannot exceed ${MAX_DECISION_REASON_LENGTH} characters.`,
    };
  }

  return { ok: true, reason };
}

function canReporterCancel(ticket) {
  return Boolean(
    ticket &&
    ticket.status === "Submitted" &&
    !ticket.assignedRepairer &&
    ticket.hasBeenAssigned !== true
  );
}

function canManagerReject(ticket) {
  return canReporterCancel(ticket);
}

function canManagerCancelAssignment(ticket) {
  return Boolean(
    ticket &&
    ticket.status === "Submitted" &&
    ticket.assignedRepairer
  );
}

function canManagerStopWork(ticket) {
  return Boolean(
    ticket &&
    ticket.status === "In Progress" &&
    ticket.assignedRepairer
  );
}

module.exports = {
  normalizeDecisionReason,
  canReporterCancel,
  canManagerReject,
  canManagerCancelAssignment,
  canManagerStopWork,
};
