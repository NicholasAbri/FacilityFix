function buildUnreadConversationPipeline(userId, baseMatch = {}) {
  if (!userId) {
    throw new TypeError("A user ID is required to count unread conversations.");
  }

  return [
    {
      $match: {
        ...baseMatch,
        lastMessageAt: { $ne: null },
        lastMessageSender: {
          $exists: true,
          $nin: [null, userId],
        },
      },
    },
    {
      $addFields: {
        _viewerReadState: {
          $arrayElemAt: [
            {
              $filter: {
                input: { $ifNull: ["$readStates", []] },
                as: "readState",
                cond: { $eq: ["$$readState.user", userId] },
              },
            },
            0,
          ],
        },
      },
    },
    {
      $match: {
        $expr: {
          $or: [
            {
              $eq: [
                { $ifNull: ["$_viewerReadState.lastReadAt", null] },
                null,
              ],
            },
            {
              $gt: [
                "$lastMessageAt",
                "$_viewerReadState.lastReadAt",
              ],
            },
          ],
        },
      },
    },
  ];
}

module.exports = { buildUnreadConversationPipeline };
