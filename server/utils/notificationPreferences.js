const PREFERENCE_KEY_BY_CATEGORY = {
  ticket: "ticketUpdates",
  assignment: "ticketUpdates",
  ticket_status: "ticketUpdates",
  message: "messages",
  profile: "profileUpdates",
  announcement: "announcements",
  general: "general",
};

const REQUIRED_CATEGORIES = new Set(["access", "email", "security", "ticket_decision"]);

function isNotificationEnabled(category, userPreferences = {}) {
  if (REQUIRED_CATEGORIES.has(category)) return true;

  const preferenceKey = PREFERENCE_KEY_BY_CATEGORY[category];
  if (!preferenceKey) return true;

  return userPreferences?.inbox?.notificationCategories?.[preferenceKey] !== false;
}

module.exports = {
  isNotificationEnabled,
};
