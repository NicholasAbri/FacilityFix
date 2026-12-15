const express = require("express");
const mongoose = require("mongoose");
const path = require("path");

const Ticket = require("../models/Ticket");
const TicketConversation = require("../models/TicketConversation");
const TicketMessage = require("../models/TicketMessage");
const PrivateTicketConversation = require("../models/PrivateTicketConversation");
const PrivateTicketMessage = require("../models/PrivateTicketMessage");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");
const { createNotifications } = require("../services/notifications");
const { canAccessTicketConversation } = require("../utils/ticketConversationAccess");
const { canAccessPrivateConversation } = require("../utils/privateConversationAccess");
const { buildUnreadConversationPipeline } = require("../utils/unreadConversationPipeline");
const uploadMessageAttachments = require("../middleware/messageAttachments");
const { cloudinary, cloudinaryConfigured } = require("../config/cloudinary");

const router = express.Router();

router.use(requireAuth);

const MESSAGE_LIMIT = 100;
const VALID_TYPES = ["public", "internal", "private"];

function parseType(value) {
  const type = typeof value === "string" ? value.trim().toLowerCase() : "";
  return VALID_TYPES.includes(type) ? type : "";
}

function readStateFor(conversation, userId) {
  return conversation?.readStates?.find(
    (state) => state.user?.toString() === userId.toString(),
  ) || null;
}

function isConversationUnread(conversation, userId) {
  if (!conversation?.lastMessageAt || !conversation.lastMessageSender) {
    return false;
  }

  if (conversation.lastMessageSender.toString() === userId.toString()) {
    return false;
  }

  const readState = readStateFor(conversation, userId);
  return !readState?.lastReadAt ||
    new Date(conversation.lastMessageAt) > new Date(readState.lastReadAt);
}

async function markConversationRead(conversation, userId) {
  if (!conversation) return null;

  const now = new Date();
  const existing = readStateFor(conversation, userId);
  const lastReadAt =
    existing?.lastReadAt && new Date(existing.lastReadAt) > now
      ? existing.lastReadAt
      : now;

  if (existing) {
    existing.lastReadAt = lastReadAt;
    await TicketConversation.updateOne(
      { _id: conversation._id, "readStates.user": userId },
      { $max: { "readStates.$.lastReadAt": lastReadAt } },
    );
  } else {
    conversation.readStates.push({
      user: userId,
      lastReadAt,
    });
    const result = await TicketConversation.updateOne(
      { _id: conversation._id, "readStates.user": { $ne: userId } },
      {
        $push: {
          readStates: {
            user: userId,
            lastReadAt,
          },
        },
      },
    );

    if (result.modifiedCount === 0) {
      await TicketConversation.updateOne(
        { _id: conversation._id, "readStates.user": userId },
        { $max: { "readStates.$.lastReadAt": lastReadAt } },
      );
    }
  }

  return lastReadAt;
}

async function markMessageNotificationsRead(userId, ticketId, type, readAt) {
  try {
    await Notification.updateMany(
      {
        recipient: userId,
        category: "message",
        relatedTicket: ticketId,
        relatedConversationType: type,
        readAt: null,
      },
      { $set: { readAt } },
    );
  } catch (error) {
    // A notification update must not block access to the conversation itself.
    console.error("Marking message notifications as read failed:", error.message);
  }
}

async function markPrivateConversationRead(conversation, userId) {
  if (!conversation) return null;

  const now = new Date();
  const existing = readStateFor(conversation, userId);
  const lastReadAt =
    existing?.lastReadAt && new Date(existing.lastReadAt) > now
      ? existing.lastReadAt
      : now;

  if (existing) {
    existing.lastReadAt = lastReadAt;
    await PrivateTicketConversation.updateOne(
      { _id: conversation._id, "readStates.user": userId },
      { $max: { "readStates.$.lastReadAt": lastReadAt } },
    );
  } else {
    conversation.readStates.push({ user: userId, lastReadAt });
    const result = await PrivateTicketConversation.updateOne(
      { _id: conversation._id, "readStates.user": { $ne: userId } },
      { $push: { readStates: { user: userId, lastReadAt } } },
    );

    if (result.modifiedCount === 0) {
      await PrivateTicketConversation.updateOne(
        { _id: conversation._id, "readStates.user": userId },
        { $max: { "readStates.$.lastReadAt": lastReadAt } },
      );
    }
  }

  return lastReadAt;
}

async function markPrivateMessageNotificationsRead(userId, conversationId, readAt) {
  try {
    await Notification.updateMany(
      {
        recipient: userId,
        category: "message",
        relatedConversationType: "private",
        relatedConversationId: conversationId,
        readAt: null,
      },
      { $set: { readAt } },
    );
  } catch (error) {
    console.error("Marking private message notifications as read failed:", error.message);
  }
}

async function findOrCreatePrivateConversation(ticketId, reporterId) {
  try {
    return await PrivateTicketConversation.findOneAndUpdate(
      { ticket: ticketId, reporter: reporterId },
      {
        $setOnInsert: {
          ticket: ticketId,
          reporter: reporterId,
          readStates: [],
        },
      },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;

    const existing = await PrivateTicketConversation.findOne({
      ticket: ticketId,
      reporter: reporterId,
    });
    if (!existing) throw error;
    return existing;
  }
}

async function privateMessageRecipients(conversation, senderId) {
  const managers = await User.find({
    role: "manager",
    isActive: true,
  }).select("_id");

  const recipients = new Set(managers.map((manager) => manager._id.toString()));
  recipients.add(conversation.reporter.toString());
  recipients.delete(senderId.toString());
  return [...recipients];
}

async function findPrivateConversationForUser(ticket, user, conversationId, createForReporter = false) {
  if (user.role === "reporter") {
    const authorization = await ReporterAuthorization.findOne({
      email: user.email,
      registeredUser: user._id,
      isActive: true,
    });

    if (!authorization) return null;

    if (conversationId) {
      if (!mongoose.Types.ObjectId.isValid(conversationId)) return null;
      const conversation = await PrivateTicketConversation.findOne({
        _id: conversationId,
        ticket: ticket._id,
        reporter: user._id,
      });
      return canAccessPrivateConversation(conversation, user) ? conversation : null;
    }

    if (createForReporter) {
      const conversation = await findOrCreatePrivateConversation(ticket._id, user._id);
      return canAccessPrivateConversation(conversation, user) ? conversation : null;
    }

    const conversation = await PrivateTicketConversation.findOne({
      ticket: ticket._id,
      reporter: user._id,
    });
    return canAccessPrivateConversation(conversation, user) ? conversation : null;
  }

  if (user.role === "manager") {
    if (!conversationId || !mongoose.Types.ObjectId.isValid(conversationId)) {
      return null;
    }

    const conversation = await PrivateTicketConversation.findOne({
      _id: conversationId,
      ticket: ticket._id,
    });
    return canAccessPrivateConversation(conversation, user) ? conversation : null;
  }

  return null;
}

async function countUnreadConversationCounts(user) {
  const unreadByType = {
    public: 0,
    private: 0,
    internal: 0,
  };

  let ticketMatch = {};

  if (user.role === "reporter") {
    const ticketIds = await Ticket.distinct("_id", { reporter: user._id });
    if (!ticketIds.length) {
      ticketMatch = null;
    } else {
      ticketMatch = { ticket: { $in: ticketIds } };
    }
  } else if (user.role === "repairer") {
    const ticketIds = await Ticket.distinct("_id", {
      assignedRepairer: user._id,
    });
    if (!ticketIds.length) {
      ticketMatch = null;
    } else {
      ticketMatch = { ticket: { $in: ticketIds } };
    }
  } else if (user.role !== "manager") {
    return { unreadCount: 0, unreadByType };
  }

  const ticketConversationPromise = ticketMatch
    ? TicketConversation.aggregate([
        ...buildUnreadConversationPipeline(user._id, ticketMatch),
        {
          $group: {
            _id: "$type",
            count: { $sum: 1 },
          },
        },
      ])
    : Promise.resolve([]);

  const canViewPrivate = ["manager", "reporter"].includes(user.role);
  const privateMatch = user.role === "reporter"
    ? { reporter: user._id }
    : {};

  const privateConversationPromise = canViewPrivate
    ? PrivateTicketConversation.aggregate([
        ...buildUnreadConversationPipeline(user._id, privateMatch),
        { $count: "count" },
      ])
    : Promise.resolve([]);

  const [ticketCounts, privateCounts] = await Promise.all([
    ticketConversationPromise,
    privateConversationPromise,
  ]);

  ticketCounts.forEach((item) => {
    if (Object.prototype.hasOwnProperty.call(unreadByType, item._id)) {
      unreadByType[item._id] = item.count;
    }
  });
  unreadByType.private = privateCounts[0]?.count || 0;

  return {
    unreadCount: Object.values(unreadByType).reduce((total, count) => total + count, 0),
    unreadByType,
  };
}

async function buildConversationList(user, requestedType = "all", limit = 50) {
  const rows = [];
  const canViewPrivate = ["manager", "reporter"].includes(user.role);
  let ticketIds = null;

  if (requestedType !== "private") {
    if (user.role === "reporter") {
      ticketIds = await Ticket.distinct("_id", { reporter: user._id });
    } else if (user.role === "repairer") {
      ticketIds = await Ticket.distinct("_id", { assignedRepairer: user._id });
    } else if (user.role !== "manager") {
      return { rows, hasMore: false };
    }
  }

  const conversationQuery = {};
  if (ticketIds !== null) conversationQuery.ticket = { $in: ticketIds };
  if (requestedType === "public" || requestedType === "internal") {
    conversationQuery.type = requestedType;
  }

  const shouldLoadTicketConversations = requestedType !== "private";
  const shouldLoadPrivateConversations =
    canViewPrivate && ["all", "private"].includes(requestedType);
  const privateQuery = user.role === "reporter"
    ? { reporter: user._id }
    : {};

  // The public/internal list and private Reporter–Manager list are independent.
  // Fetch them together so one slow query does not make the other wait.
  const [conversations, privateConversations] = await Promise.all([
    shouldLoadTicketConversations
      ? TicketConversation.find(conversationQuery)
          .sort({ lastMessageAt: -1, updatedAt: -1 })
          .limit(limit + 1)
          .populate({
            path: "ticket",
            select: "ticketNumber location status updatedAt reporter assignedRepairer",
            populate: [
              { path: "reporter", select: "name username" },
              { path: "assignedRepairer", select: "name username" },
            ],
          })
          .lean()
      : Promise.resolve([]),
    shouldLoadPrivateConversations
      ? PrivateTicketConversation.find(privateQuery)
          .sort({ lastMessageAt: -1, updatedAt: -1 })
          .limit(limit + 1)
          .populate({
            path: "ticket",
            select: "ticketNumber location status updatedAt",
          })
          .populate("reporter", "name username")
          .lean()
      : Promise.resolve([]),
  ]);

  const hasMore = conversations.length > limit || privateConversations.length > limit;
  const visibleConversations = conversations.slice(0, limit);
  const visiblePrivateConversations = privateConversations.slice(0, limit);

  for (const conversation of visibleConversations) {
    const ticket = conversation.ticket;
    if (!ticket) continue;

    // Recheck role scope against the populated current assignment/ownership.
    if (
      user.role === "reporter" &&
      ticket.reporter?._id?.toString() !== user._id.toString()
    ) continue;
    if (
      user.role === "repairer" &&
      ticket.assignedRepairer?._id?.toString() !== user._id.toString()
    ) continue;
    if (
      conversation.type === "internal" &&
      (user.role === "reporter" ||
        (user.role === "repairer" &&
          ticket.assignedRepairer?._id?.toString() !== user._id.toString()))
    ) continue;

    rows.push({
      id: conversation._id.toString(),
      ticketId: ticket._id.toString(),
      ticketNumber: ticket.ticketNumber,
      location: ticket.location,
      status: ticket.status,
      type: conversation.type,
      reporterName: ticket.reporter?.name || "Reporter",
      assignedRepairerName: ticket.assignedRepairer?.name || "",
      lastMessageAt: conversation.lastMessageAt || null,
      lastMessagePreview: conversation.type === "internal"
        ? ""
        : conversation.lastMessagePreview || "",
      lastMessageSender: conversation.lastMessageSender?.toString() || null,
      unread: isConversationUnread(conversation, user._id),
      updatedAt: conversation.lastMessageAt || conversation.updatedAt || ticket.updatedAt,
      hasMessages: Boolean(conversation.lastMessageAt),
    });
  }

  for (const conversation of visiblePrivateConversations) {
    if (!conversation.ticket || !conversation.reporter) continue;

    rows.push({
      id: conversation._id.toString(),
      conversationId: conversation._id.toString(),
      ticketId: conversation.ticket._id.toString(),
      ticketNumber: conversation.ticket.ticketNumber,
      location: conversation.ticket.location,
      status: conversation.ticket.status,
      type: "private",
      reporterName: conversation.reporter.name || "Reporter",
      privateReporterName: conversation.reporter.name || "Reporter",
      lastMessageAt: conversation.lastMessageAt || null,
      lastMessagePreview: conversation.lastMessagePreview || "",
      lastMessageSender: conversation.lastMessageSender?.toString() || null,
      unread: isConversationUnread(conversation, user._id),
      updatedAt: conversation.lastMessageAt || conversation.updatedAt || conversation.ticket.updatedAt,
      hasMessages: Boolean(conversation.lastMessageAt),
    });
  }

  rows.sort((left, right) => {
    const leftDate = new Date(left.lastMessageAt || left.updatedAt || 0).getTime();
    const rightDate = new Date(right.lastMessageAt || right.updatedAt || 0).getTime();
    return rightDate - leftDate;
  });

  return { rows, hasMore };
}

async function publicMessage(message, viewerId) {
  const attachments = await Promise.all((message.attachments || []).map(async (attachment, index) => {
    let url = "";

    try {
      url = cloudinary.utils.private_download_url(
        attachment.publicId,
        attachment.format,
        {
          resource_type: attachment.resourceType || "image",
          type: "authenticated",
          expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
          attachment: false,
        },
      );
    } catch (error) {
      console.error("Creating private message attachment URL failed:", error.message);
    }

    return {
      id: `${message._id.toString()}:${index}`,
      url,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
    };
  }));

  return {
    id: message._id.toString(),
    body: message.body || "",
    sender: {
      id: message.sender?._id?.toString() || message.sender?.toString(),
      name: message.senderName,
      role: message.senderRole,
    },
    mine: message.sender?._id
      ? message.sender._id.toString() === viewerId.toString()
      : message.sender.toString() === viewerId.toString(),
    attachments,
    createdAt: message.createdAt,
  };
}

function uploadMessageAttachment(file, conversationId) {
  const fileName = path.basename(file.originalname || "attachment")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 160) || "attachment";
  const extension = path.extname(fileName).replace(".", "").toLowerCase();
  const formatByMimeType = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `facilityfix/message-attachments/${conversationId}`,
        resource_type: "image",
        type: "authenticated",
        use_filename: true,
        unique_filename: true,
        filename_override: fileName,
      },
      (error, result) => {
        if (error) return reject(error);

        if (!result?.public_id) {
          return reject(new Error("Cloudinary did not return an attachment ID."));
        }

        resolve({
          publicId: result.public_id,
          resourceType: "image",
          format: result.format || formatByMimeType[file.mimetype] || extension,
          mimeType: file.mimetype,
          fileName,
          sizeBytes: file.size,
        });
      },
    );

    stream.end(file.buffer);
  });
}

async function deleteMessageAttachments(attachments = []) {
  await Promise.all(attachments.map(async (attachment) => {
    try {
      await cloudinary.uploader.destroy(attachment.publicId, {
        resource_type: attachment.resourceType || "image",
        type: "authenticated",
        invalidate: true,
      });
    } catch (error) {
      console.error("Cleaning up private message attachment failed:", error.message);
    }
  }));
}

async function findOrCreateConversation(ticketId, type) {
  try {
    return await TicketConversation.findOneAndUpdate(
      { ticket: ticketId, type },
      {
        $setOnInsert: {
          ticket: ticketId,
          type,
          readStates: [],
        },
      },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    // A concurrent first message may win the unique ticket/type insert.
    if (error.code !== 11000) throw error;

    const existing = await TicketConversation.findOne({
      ticket: ticketId,
      type,
    });

    if (!existing) throw error;
    return existing;
  }
}

async function messageRecipients(ticket, type, senderId) {
  const managerUsers = await User.find({
    role: "manager",
    isActive: true,
  }).select("_id");

  const recipients = new Set(managerUsers.map((user) => user._id.toString()));

  if (ticket.reporter) recipients.add(ticket.reporter.toString());
  if (ticket.assignedRepairer) recipients.add(ticket.assignedRepairer.toString());

  if (type === "internal") {
    recipients.clear();
    managerUsers.forEach((user) => recipients.add(user._id.toString()));
    if (ticket.assignedRepairer) {
      recipients.add(ticket.assignedRepairer.toString());
    }
  }

  recipients.delete(senderId.toString());
  return [...recipients];
}

// List each ticket thread visible to the signed-in role.
// GET /api/messages/conversations?type=all|public|internal
router.get("/conversations", async (req, res) => {
  try {
    const requestedType = String(req.query.type || "all").toLowerCase();

    if (!["all", ...VALID_TYPES].includes(requestedType)) {
      return res.status(400).json({
        message: "Choose a valid conversation view.",
      });
    }

    if (
      (req.user.role === "reporter" && requestedType === "internal") ||
      (req.user.role === "repairer" && requestedType === "private")
    ) {
      return res.status(403).json({
        message: "That conversation channel is not available to your role.",
      });
    }

    const requestedPage = Number.parseInt(req.query.page, 10) || 1;
    const page = Math.max(1, Math.min(requestedPage, 10));
    const result = await buildConversationList(req.user, requestedType, page * 50);
    const conversations = result.rows;

    return res.json({
      conversations,
      hasMore: page < 10 && result.hasMore,
      page,
      unreadCount: conversations.filter((conversation) => conversation.unread).length,
    });
  } catch (error) {
    console.error("Loading ticket conversations failed:", error.message);
    return res.status(500).json({
      message: "Unable to load ticket conversations.",
    });
  }
});

// Count unread conversation threads for the signed-in user.
// GET /api/messages/unread-count
router.get("/unread-count", async (req, res) => {
  try {
    // This endpoint must stay lightweight: it is polled from the workspace
    // every few seconds and must never populate or build the full Inbox list.
    const counts = await countUnreadConversationCounts(req.user);
    return res.json(counts);
  } catch (error) {
    console.error("Counting unread ticket conversations failed:", error.message);
    return res.status(500).json({
      message: "Unable to check unread conversations.",
    });
  }
});

// Read one ticket conversation.
// GET /api/messages/tickets/:ticketId?type=public|internal
router.get("/tickets/:ticketId", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.ticketId)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const type = parseType(req.query.type);
    if (!type) {
      return res.status(400).json({ message: "Choose a valid conversation type." });
    }

    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    const isPrivate = type === "private";
    let conversation = null;
    let privateReporter = null;

    if (isPrivate) {
      conversation = await findPrivateConversationForUser(
        ticket,
        req.user,
        req.query.conversationId,
        req.user.role === "reporter",
      );

      if (!conversation) {
        return res.status(
          req.user.role === "manager" ? 404 : 403,
        ).json({
          message: req.user.role === "manager"
            ? "This private Reporter conversation could not be found."
            : "You do not have access to this private Reporter conversation.",
        });
      }

      privateReporter = await User.findById(conversation.reporter)
        .select("name username")
        .lean();
    } else {
      if (!canAccessTicketConversation(ticket, req.user, type)) {
        return res.status(403).json({
          message: "You do not have access to this ticket conversation.",
        });
      }

      conversation = await TicketConversation.findOne({
        ticket: ticket._id,
        type,
      });
    }

    let lastReadAt = readStateFor(conversation, req.user._id)?.lastReadAt || null;
    const autoMarkRead =
      req.user.preferences?.inbox?.markMessagesReadOnOpen !== false;

    if (conversation && autoMarkRead) {
      if (isPrivate) {
        lastReadAt = await markPrivateConversationRead(conversation, req.user._id);
        await markPrivateMessageNotificationsRead(
          req.user._id,
          conversation._id,
          lastReadAt,
        );
      } else {
        lastReadAt = await markConversationRead(conversation, req.user._id);
        await markMessageNotificationsRead(
          req.user._id,
          ticket._id,
          type,
          lastReadAt,
        );
      }
    }

    let messages = [];
    let hasMore = false;
    let nextCursor = null;

    if (conversation) {
      const messageFilter = { conversation: conversation._id };

      if (req.query.before) {
        const cursor = String(req.query.before);
        const separator = cursor.lastIndexOf("|");
        const timestamp = separator >= 0 ? cursor.slice(0, separator) : "";
        const messageId = separator >= 0 ? cursor.slice(separator + 1) : "";
        const beforeDate = new Date(timestamp);

        if (
          separator < 0 ||
          Number.isNaN(beforeDate.getTime()) ||
          !mongoose.Types.ObjectId.isValid(messageId)
        ) {
          return res.status(400).json({
            message: "The message history cursor is invalid.",
          });
        }

        messageFilter.$or = [
          { createdAt: { $lt: beforeDate } },
          { createdAt: beforeDate, _id: { $lt: messageId } },
        ];
      }

      const MessageModel = isPrivate ? PrivateTicketMessage : TicketMessage;
      const page = await MessageModel.find(messageFilter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(MESSAGE_LIMIT + 1)
        .lean();

      hasMore = page.length > MESSAGE_LIMIT;
      messages = page.slice(0, MESSAGE_LIMIT);

      if (hasMore && messages.length) {
        const oldest = messages[messages.length - 1];
        nextCursor = `${oldest.createdAt.toISOString()}|${oldest._id.toString()}`;
      }

      messages.reverse();
    }

    await ticket.populate([
      { path: "reporter", select: "name username" },
      { path: "assignedRepairer", select: "name username" },
    ]);

    return res.json({
      ticket: {
        id: ticket._id.toString(),
        ticketNumber: ticket.ticketNumber,
        location: ticket.location,
        status: ticket.status,
        reporter: ticket.reporter
          ? { id: ticket.reporter._id.toString(), name: ticket.reporter.name }
          : null,
        assignedRepairer: ticket.assignedRepairer
          ? { id: ticket.assignedRepairer._id.toString(), name: ticket.assignedRepairer.name }
          : null,
      },
      type,
      conversationId: conversation?._id?.toString() || null,
      privateReporter: privateReporter
        ? { id: privateReporter._id.toString(), name: privateReporter.name }
        : null,
      messages: await Promise.all(
        messages.map((message) => publicMessage(message, req.user._id)),
      ),
      hasMore,
      nextCursor,
      unread: Boolean(
        conversation && isConversationUnread(conversation, req.user._id),
      ),
      lastReadAt,
      canMarkRead: !autoMarkRead,
    });
  } catch (error) {
    console.error("Loading ticket conversation failed:", error.message);
    return res.status(500).json({
      message: "Unable to load this ticket conversation.",
    });
  }
});

// Send a message to the shared or internal ticket thread.
// POST /api/messages/tickets/:ticketId?type=public|internal
router.post("/tickets/:ticketId", uploadMessageAttachments, async (req, res) => {
  const uploadedAttachments = [];
  let messageStored = false;

  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.ticketId)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const type = parseType(req.query.type);
    if (!type) {
      return res.status(400).json({ message: "Choose a valid conversation type." });
    }

    const body =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";

    const files = Array.isArray(req.files) ? req.files : [];

    if ((!body && !files.length) || body.length > 4000) {
      return res.status(400).json({
        message: "Enter a message or attach a file. Messages support up to 4,000 characters.",
      });
    }

    if (files.length && !cloudinaryConfigured) {
      return res.status(503).json({
        message: "Secure message attachments are unavailable. Please contact the facility manager.",
      });
    }

    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    const isPrivate = type === "private";
    let conversation = null;
    let message = null;
    let latestConversation = null;
    const now = new Date();

    if (isPrivate) {
      if (!["manager", "reporter"].includes(req.user.role)) {
        return res.status(403).json({
          message: "Private Reporter-Manager conversations are not available to your role.",
        });
      }

      conversation = await findPrivateConversationForUser(
        ticket,
        req.user,
        req.query.conversationId,
        req.user.role === "reporter",
      );

      if (!conversation) {
        return res.status(403).json({
          message: "You do not have permission to send messages in this private conversation.",
        });
      }

      for (const file of files) {
        uploadedAttachments.push(
          await uploadMessageAttachment(file, conversation._id),
        );
      }

      message = await PrivateTicketMessage.create({
        conversation: conversation._id,
        ticket: ticket._id,
        sender: req.user._id,
        senderName: req.user.name,
        senderRole: req.user.role,
        body,
        attachments: uploadedAttachments,
        createdAt: now,
        updatedAt: now,
      });
      messageStored = true;

      await PrivateTicketConversation.updateOne(
        {
          _id: conversation._id,
          $or: [
            { lastMessageAt: null },
            { lastMessageAt: { $lt: now } },
            {
              lastMessageAt: now,
              lastMessageId: { $lt: message._id },
            },
          ],
        },
        {
          $set: {
            lastMessageAt: now,
            lastMessageId: message._id,
            lastMessagePreview: body
              ? body.slice(0, 180)
              : `Sent ${uploadedAttachments.length} attachment${uploadedAttachments.length === 1 ? "" : "s"}`,
            lastMessageSender: req.user._id,
          },
        },
      );

      latestConversation = await PrivateTicketConversation.findById(conversation._id);
      await markPrivateConversationRead(latestConversation, req.user._id);
    } else {
      if (!canAccessTicketConversation(ticket, req.user, type)) {
        return res.status(403).json({
          message: "You do not have permission to send messages in this conversation.",
        });
      }

      if (type === "internal" && !ticket.assignedRepairer) {
        return res.status(409).json({
          message: "An internal discussion requires a currently assigned Repairer.",
        });
      }

      conversation = await findOrCreateConversation(ticket._id, type);

      for (const file of files) {
        uploadedAttachments.push(
          await uploadMessageAttachment(file, conversation._id),
        );
      }

      message = await TicketMessage.create({
        conversation: conversation._id,
        ticket: ticket._id,
        type,
        sender: req.user._id,
        senderName: req.user.name,
        senderRole: req.user.role,
        body,
        attachments: uploadedAttachments,
        createdAt: now,
        updatedAt: now,
      });
      messageStored = true;

      await TicketConversation.updateOne(
        {
          _id: conversation._id,
          $or: [
            { lastMessageAt: null },
            { lastMessageAt: { $lt: now } },
            {
              lastMessageAt: now,
              lastMessageId: { $lt: message._id },
            },
          ],
        },
        {
          $set: {
            lastMessageAt: now,
            lastMessageId: message._id,
            lastMessagePreview: body
              ? body.slice(0, 180)
              : `Sent ${uploadedAttachments.length} attachment${uploadedAttachments.length === 1 ? "" : "s"}`,
            lastMessageSender: req.user._id,
          },
        },
      );

      latestConversation = await TicketConversation.findById(conversation._id);
      await markConversationRead(latestConversation, req.user._id);
    }

    try {
      const recipients = isPrivate
        ? await privateMessageRecipients(latestConversation, req.user._id)
        : await messageRecipients(ticket, type, req.user._id);
      const targetPath =
        `/inbox?view=messages&ticketId=${ticket._id.toString()}&type=${type}` +
        (isPrivate ? `&conversationId=${latestConversation._id.toString()}` : "");

      await createNotifications(recipients, {
        category: "message",
        title: `New message on ticket #${ticket.ticketNumber}`,
        message: isPrivate
          ? files.length
            ? `${req.user.name} sent you a private message with attachments about this maintenance ticket.`
            : `${req.user.name} sent you a private message about this maintenance ticket.`
          : type === "internal"
            ? files.length
              ? `${req.user.name} sent attachments in the internal discussion.`
              : `${req.user.name} sent a message in the internal discussion.`
            : files.length
              ? `${req.user.name} sent attachments about this maintenance ticket.`
              : `${req.user.name} sent a message about this maintenance ticket.`,
        targetPath,
        relatedTicket: ticket._id,
        relatedConversationType: type,
        relatedConversationId: latestConversation._id,
        sender: req.user._id,
        senderName: req.user.name,
      });
    } catch (notificationError) {
      // The message is already stored; a failed alert must not invite a duplicate resend.
      console.error("Delivering ticket message alerts failed:", notificationError.message);
    }

    return res.status(201).json({
      message: "Your message has been sent.",
      conversation: {
        id: latestConversation._id.toString(),
        ticketId: ticket._id.toString(),
        type,
        lastMessageAt: latestConversation.lastMessageAt,
        lastMessagePreview: latestConversation.lastMessagePreview,
      },
      sentMessage: await publicMessage(message, req.user._id),
    });
  } catch (error) {
    if (!messageStored && uploadedAttachments.length) {
      await deleteMessageAttachments(uploadedAttachments);
    }

    console.error("Sending ticket message failed:", error.message);
    return res.status(500).json({
      message: "Unable to send your message.",
    });
  }
});

// Explicitly mark one conversation as read when auto-read is disabled.
// PATCH /api/messages/tickets/:ticketId/read?type=public|internal
router.patch("/tickets/:ticketId/read", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.ticketId)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const type = parseType(req.query.type);
    if (!type) {
      return res.status(400).json({ message: "Choose a valid conversation type." });
    }

    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    let conversation = null;
    let readAt = null;

    if (type === "private") {
      conversation = await findPrivateConversationForUser(
        ticket,
        req.user,
        req.query.conversationId,
        false,
      );

      if (!conversation) {
        return res.status(403).json({
          message: "You do not have permission to update this private conversation.",
        });
      }

      readAt = await markPrivateConversationRead(conversation, req.user._id);
      if (readAt) {
        await markPrivateMessageNotificationsRead(
          req.user._id,
          conversation._id,
          readAt,
        );
      }
    } else {
      if (!canAccessTicketConversation(ticket, req.user, type)) {
        return res.status(403).json({
          message: "You do not have permission to update this conversation.",
        });
      }

      conversation = await TicketConversation.findOne({
        ticket: ticket._id,
        type,
      });

      readAt = await markConversationRead(conversation, req.user._id);
      if (readAt) {
        await markMessageNotificationsRead(req.user._id, ticket._id, type, readAt);
      }
    }

    return res.json({
      message: "Conversation marked as read.",
      readAt,
    });
  } catch (error) {
    console.error("Marking ticket conversation as read failed:", error.message);
    return res.status(500).json({
      message: "Unable to mark this conversation as read.",
    });
  }
});

module.exports = router;
