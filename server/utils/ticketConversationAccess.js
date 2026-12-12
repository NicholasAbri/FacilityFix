function sameId(left, right) {
  if (!left || !right) return false;
  return left.toString() === right.toString();
}

function canAccessTicketConversation(ticket, user, type) {
  if (!ticket || !user || !["public", "internal"].includes(type)) {
    return false;
  }

  if (user.role === "manager") return true;

  if (user.role === "reporter") {
    return type === "public" && sameId(ticket.reporter, user._id);
  }

  if (user.role === "repairer") {
    return sameId(ticket.assignedRepairer, user._id);
  }

  return false;
}

module.exports = {
  canAccessTicketConversation,
  sameId,
};
