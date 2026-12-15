function sameId(left, right) {
  if (!left || !right) return false;
  return left.toString() === right.toString();
}

function canAccessPrivateConversation(conversation, user) {
  if (!conversation || !user) return false;

  if (user.role === "manager") return true;

  return user.role === "reporter" &&
    sameId(conversation.reporter, user._id);
}

module.exports = {
  canAccessPrivateConversation,
};
