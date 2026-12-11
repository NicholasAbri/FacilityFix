function sameId(left, right) {
  return Boolean(left && right && left.toString() === right.toString());
}

function canViewTicketParticipantProfile({ user, ticket, participantId }) {
  if (!user || !ticket || !participantId) return false;

  const isManager = user.role === "manager";
  const isReporterOnThisTicket =
    user.role === "reporter" && sameId(ticket.reporter, user._id);
  const isAssignedRepairerOnThisTicket =
    user.role === "repairer" && sameId(ticket.assignedRepairer, user._id);

  if (!isManager && !isReporterOnThisTicket && !isAssignedRepairerOnThisTicket) {
    return false;
  }

  const isReporterParticipant = sameId(ticket.reporter, participantId);
  const isAssignedRepairerParticipant = sameId(ticket.assignedRepairer, participantId);

  return isReporterParticipant || isAssignedRepairerParticipant;
}

module.exports = {
  canViewTicketParticipantProfile,
};
