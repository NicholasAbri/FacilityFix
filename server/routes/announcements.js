const express = require("express");
const mongoose = require("mongoose");

const Announcement = require("../models/Announcement");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { isNotificationEnabled } = require("../utils/notificationPreferences");

const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireRole("manager"));

const VALID_AUDIENCES = ["everyone", "reporters", "repairers", "individual"];

// Manager announcement history.
router.get("/", async (req, res) => {
  try {
    const announcements = await Announcement.find({
      createdBy: req.user._id,
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("targetUser", "name email role");

    return res.json(
      announcements.map((announcement) => ({
        id: announcement._id.toString(),
        title: announcement.title,
        message: announcement.message,
        audience: announcement.audience,
        recipientCount: announcement.recipientCount,
        targetUser: announcement.targetUser
          ? {
              id: announcement.targetUser._id.toString(),
              name: announcement.targetUser.name,
              email: announcement.targetUser.email,
              role: announcement.targetUser.role,
            }
          : null,
        createdAt: announcement.createdAt,
      })),
    );
  } catch (error) {
    console.error("Fetching announcements failed:", error.message);

    return res.status(500).json({
      message: "Unable to load announcement history.",
    });
  }
});

// Active Reporter and Repairer accounts available for individual announcements.
router.get("/recipients", async (req, res) => {
  try {
    const users = await User.find({
      _id: { $ne: req.user._id },
      isActive: true,
    })
      .select("name email role")
      .sort({ name: 1 });

    return res.json(
      users.map((user) => ({
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      })),
    );
  } catch (error) {
    console.error("Fetching announcement recipients failed:", error.message);

    return res.status(500).json({
      message: "Unable to load announcement recipients.",
    });
  }
});

// Create a broadcast or individual announcement and place it in each recipient's Inbox.
router.post("/", async (req, res) => {
  try {
    const title =
      typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const audience =
      typeof req.body?.audience === "string"
        ? req.body.audience.trim().toLowerCase()
        : "";
    const targetUserId =
      typeof req.body?.targetUserId === "string"
        ? req.body.targetUserId.trim()
        : "";

    if (!title || title.length > 140) {
      return res.status(400).json({
        message: "Enter an announcement title of up to 140 characters.",
      });
    }

    if (!message || message.length > 2000) {
      return res.status(400).json({
        message: "Enter an announcement message of up to 2,000 characters.",
      });
    }

    if (!VALID_AUDIENCES.includes(audience)) {
      return res.status(400).json({
        message: "Choose a valid announcement audience.",
      });
    }

    if (audience === "individual" && !mongoose.Types.ObjectId.isValid(targetUserId)) {
      return res.status(400).json({
        message: "Choose the individual who should receive this announcement.",
      });
    }

    if (audience !== "individual" && targetUserId) {
      return res.status(400).json({
        message: "An individual recipient is only valid for individual announcements.",
      });
    }

    const recipientFilter = {
      isActive: true,
      _id: { $ne: req.user._id },
    };

    if (audience === "reporters") recipientFilter.role = "reporter";
    if (audience === "repairers") recipientFilter.role = "repairer";

    let recipients;

    if (audience === "individual") {
      const recipient = await User.findOne({
        $and: [
          { _id: targetUserId },
          { _id: { $ne: req.user._id } },
        ],
        isActive: true,
      }).select("_id name email role preferences.inbox.notificationCategories");

      if (!recipient) {
        return res.status(404).json({
          message: "That active FacilityFix account could not be found.",
        });
      }

      recipients = [recipient];
    } else {
      recipients = await User.find(recipientFilter).select("_id name email role preferences.inbox.notificationCategories");
    }

    if (!recipients.length) {
      return res.status(409).json({
        message: "There are no active users in the selected audience.",
      });
    }

    const eligibleRecipients = recipients.filter(
      (recipient) => isNotificationEnabled("announcement", recipient.preferences),
    );

    if (!eligibleRecipients.length) {
      return res.status(409).json({
        message: "The selected audience currently has Inbox announcements turned off.",
      });
    }

    const individualRecipient =
      audience === "individual" ? recipients[0] : null;

    const announcement = await Announcement.create({
      title,
      message,
      audience,
      targetUser: individualRecipient?._id || null,
      recipientCount: eligibleRecipients.length,
      createdBy: req.user._id,
    });

    try {
      await Notification.insertMany(
        eligibleRecipients.map((recipient) => ({
          recipient: recipient._id,
          sourceType: "announcement",
          category: "announcement",
          title,
          message,
          targetPath: "",
          announcement: announcement._id,
          sender: req.user._id,
          senderName: req.user.name,
        })),
      );
    } catch (deliveryError) {
      await Announcement.deleteOne({ _id: announcement._id });
      await Notification.deleteMany({ announcement: announcement._id });

      console.error("Delivering announcement failed:", deliveryError.message);

      return res.status(500).json({
        message: "The announcement could not be delivered. Nothing was sent.",
      });
    }

    return res.status(201).json({
      message:
        eligibleRecipients.length === 1
          ? "Announcement sent to 1 user."
          : `Announcement sent to ${eligibleRecipients.length} users.`,
      announcement: {
        id: announcement._id.toString(),
        title: announcement.title,
        message: announcement.message,
        audience: announcement.audience,
        recipientCount: eligibleRecipients.length,
        targetUser: individualRecipient
          ? {
              id: individualRecipient._id.toString(),
              name: individualRecipient.name,
              email: individualRecipient.email,
              role: individualRecipient.role,
            }
          : null,
        createdAt: announcement.createdAt,
      },
    });
  } catch (error) {
    console.error("Creating announcement failed:", error.message);

    return res.status(500).json({
      message: "Unable to send this announcement.",
    });
  }
});

module.exports = router;
