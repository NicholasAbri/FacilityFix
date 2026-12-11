const User = require("../models/User");
const Notification = require("../models/Notification");

async function createNotifications(userIds, notification) {
  const uniqueIds = [
    ...new Set(
      (userIds || [])
        .filter(Boolean)
        .map((id) => id.toString()),
    ),
  ];

  if (!uniqueIds.length) return 0;

  const category = notification.category || "general";
  const preferenceKeyByCategory = {
    ticket: "ticketUpdates",
    assignment: "ticketUpdates",
    ticket_status: "ticketUpdates",
    message: "messages",
    profile: "profileUpdates",
    announcement: "announcements",
    general: "general",
  };

  let eligibleIds = uniqueIds;

  // Account-access and email-verification notices are essential and cannot
  // be disabled from Inbox preferences.
  if (!["access", "email"].includes(category)) {
    const preferenceKey = preferenceKeyByCategory[category];
    if (preferenceKey) {
      const users = await User.find({ _id: { $in: uniqueIds } })
        .select("preferences.inbox.notificationCategories")
        .lean();

      const allowed = new Set(
        users
          .filter((user) =>
            user.preferences?.inbox?.notificationCategories?.[preferenceKey] !== false
          )
          .map((user) => user._id.toString()),
      );
      eligibleIds = uniqueIds.filter((id) => allowed.has(id));
    }
  }

  if (!eligibleIds.length) return 0;

  const documents = eligibleIds.map((recipient) => ({
    recipient,
    sourceType: notification.sourceType || "system",
    category,
    title: notification.title,
    message: notification.message,
    targetPath: notification.targetPath || "",
    relatedTicket: notification.relatedTicket || null,
    relatedConversationType: notification.relatedConversationType || null,
    announcement: notification.announcement || null,
    sender: notification.sender || null,
    senderName: notification.senderName || "",
  }));

  try {
    await Notification.insertMany(documents);
    return documents.length;
  } catch (error) {
    // Notification delivery must never undo a ticket or account workflow.
    console.error("Creating FacilityFix notifications failed:", error.message);
    return 0;
  }
}

async function notifyRole(role, notification) {
  try {
    const users = await User.find({
      role,
      isActive: true,
    }).select("_id");

    return createNotifications(
      users.map((user) => user._id),
      notification,
    );
  } catch (error) {
    console.error("Finding notification recipients failed:", error.message);
    return 0;
  }
}

async function notifyManagers(notification) {
  return notifyRole("manager", notification);
}

module.exports = {
  createNotifications,
  notifyRole,
  notifyManagers,
};
