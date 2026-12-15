const express = require("express");
const mongoose = require("mongoose");

const Notification = require("../models/Notification");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

function publicNotification(notification) {
  return {
    id: notification._id.toString(),
    sourceType: notification.sourceType,
    category: notification.category,
    title: notification.title,
    message: notification.message,
    targetPath: notification.targetPath || "",
    relatedTicket: notification.relatedTicket
      ? notification.relatedTicket.toString()
      : null,
    relatedConversationType: notification.relatedConversationType || null,
    relatedConversationId: notification.relatedConversationId
      ? notification.relatedConversationId.toString()
      : null,
    announcement: notification.announcement
      ? notification.announcement.toString()
      : null,
    senderName: notification.senderName || notification.sender?.name || "",
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}

// GET /api/notifications?filter=all|unread|system|announcement
router.get("/", async (req, res) => {
  try {
    const filter = String(req.query.filter || "all").toLowerCase();

    if (!["all", "unread", "system", "announcement"].includes(filter)) {
      return res.status(400).json({
        message: "Choose a valid Inbox filter.",
      });
    }

    const parsedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 100)
      : 30;

    const query = { recipient: req.user._id };

    if (filter === "unread") query.readAt = null;
    if (filter === "system") query.sourceType = "system";
    if (filter === "announcement") query.sourceType = "announcement";

    if (req.query.before) {
      const before = new Date(req.query.before);

      if (Number.isNaN(before.getTime())) {
        return res.status(400).json({
          message: "The Inbox cursor is invalid.",
        });
      }

      query.createdAt = { $lt: before };
    }

    const [items, unreadCount, unreadNonMessageCount] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .populate("sender", "name"),
      Notification.countDocuments({
        recipient: req.user._id,
        readAt: null,
      }),
      Notification.countDocuments({
        recipient: req.user._id,
        readAt: null,
        category: { $ne: "message" },
      }),
    ]);

    const hasMore = items.length > limit;
    const notifications = items.slice(0, limit);

    return res.json({
      notifications: notifications.map(publicNotification),
      unreadCount,
      unreadNonMessageCount,
      hasMore,
      nextCursor:
        hasMore && notifications.length
          ? notifications[notifications.length - 1].createdAt
          : null,
    });
  } catch (error) {
    console.error("Fetching Inbox notifications failed:", error.message);

    return res.status(500).json({
      message: "Unable to load your Inbox.",
    });
  }
});

// Mark every notification belonging to the signed-in user as read.
router.patch("/read-all", async (req, res) => {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } },
    );

    return res.json({
      message: "All Inbox messages have been marked as read.",
      updatedCount: result.modifiedCount,
      unreadCount: 0,
    });
  } catch (error) {
    console.error("Marking Inbox messages as read failed:", error.message);

    return res.status(500).json({
      message: "Unable to update your Inbox.",
    });
  }
});

// Mark one notification as read. Ownership is always checked in the query.
router.patch("/:id/read", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid notification ID.",
      });
    }

    const notification = await Notification.findOneAndUpdate(
      {
        _id: req.params.id,
        recipient: req.user._id,
        readAt: null,
      },
      { $set: { readAt: new Date() } },
      { returnDocument: "after" },
    ).populate("sender", "name");

    if (!notification) {
      const existing = await Notification.exists({
        _id: req.params.id,
        recipient: req.user._id,
      });

      if (!existing) {
        return res.status(404).json({
          message: "Inbox message not found.",
        });
      }

      const alreadyRead = await Notification.findOne({
        _id: req.params.id,
        recipient: req.user._id,
      }).populate("sender", "name");

      const unreadCount = await Notification.countDocuments({
        recipient: req.user._id,
        readAt: null,
      });

      return res.json({
        notification: publicNotification(alreadyRead),
        unreadCount,
      });
    }

    const unreadCount = await Notification.countDocuments({
      recipient: req.user._id,
      readAt: null,
    });

    return res.json({
      notification: publicNotification(notification),
      unreadCount,
    });
  } catch (error) {
    console.error("Updating Inbox message failed:", error.message);

    return res.status(500).json({
      message: "Unable to update this Inbox message.",
    });
  }
});

module.exports = router;
