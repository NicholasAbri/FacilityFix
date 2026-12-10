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

  const documents = uniqueIds.map((recipient) => ({
    recipient,
    sourceType: notification.sourceType || "system",
    category: notification.category || "general",
    title: notification.title,
    message: notification.message,
    targetPath: notification.targetPath || "",
    relatedTicket: notification.relatedTicket || null,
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
