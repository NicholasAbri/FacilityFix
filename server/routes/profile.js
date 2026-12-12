const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");

const User = require("../models/User");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const ProfilePhotoRequest = require("../models/ProfilePhotoRequest");
const EmailChangeRequest = require("../models/EmailChangeRequest");

const { requireAuth } = require("../middleware/auth");
const {
  emailDeliveryConfigured,
  sendVerificationEmail,
} = require("../services/email");
const uploadProfilePhoto = require("../middleware/upload");
const { cloudinary, cloudinaryConfigured } = require("../config/cloudinary");
const { createNotifications, notifyManagers } = require("../services/notifications");

const router = express.Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+[.][^\s@]+$/;
const EMAIL_VERIFICATION_MINUTES = 30;

function hashVerificationToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createVerificationToken() {
  return crypto.randomBytes(32).toString("hex");
}

function verificationLink(token) {
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(
    /\/+$/,
    "",
  );
  return `${clientUrl}/verify-email?token=${encodeURIComponent(token)}`;
}

async function emailAlreadyReserved(email, excludeUserId = null) {
  const userFilter = { email };

  if (excludeUserId) {
    userFilter._id = { $ne: excludeUserId };
  }

  const [existingUser, reporterAuthorization, repairerAuthorization] =
    await Promise.all([
      User.findOne(userFilter).select("_id"),
      ReporterAuthorization.findOne({ email }).select("_id"),
      RepairerAuthorization.findOne({ email }).select("_id"),
    ]);

  return Boolean(
    existingUser || reporterAuthorization || repairerAuthorization,
  );
}

// Email verification is public because the recipient may not be signed in.
// The token is single-use, hashed at rest, and expires after 30 minutes.
router.post("/verify-email", async (req, res) => {
  const token =
    typeof req.body?.token === "string" ? req.body.token.trim() : "";

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({
      message: "This email verification link is invalid or has expired.",
    });
  }

  const tokenHash = hashVerificationToken(token);
  let session;
  let verifiedUser = null;

  try {
    const request = await EmailChangeRequest.findOne({
      tokenHash,
      status: "pending",
      stage: "verification",
    }).select("+tokenHash");

    if (!request) {
      return res.status(400).json({
        message: "This email verification link is invalid or has expired.",
      });
    }

    if (!request.expiresAt || request.expiresAt <= new Date()) {
      request.status = "expired";
      request.tokenHash = undefined;
      request.expiresAt = null;
      await request.save();

      return res.status(400).json({
        message: "This email verification link has expired. Request a new one.",
      });
    }

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const currentRequest = await EmailChangeRequest.findOne({
        _id: request._id,
        tokenHash,
        status: "pending",
        stage: "verification",
      })
        .select("+tokenHash")
        .session(session);

      if (
        !currentRequest ||
        !currentRequest.expiresAt ||
        currentRequest.expiresAt <= new Date()
      ) {
        const invalidLink = new Error("INVALID_VERIFICATION_LINK");
        invalidLink.code = "INVALID_VERIFICATION_LINK";
        throw invalidLink;
      }

      const user = await User.findById(currentRequest.user).session(session);

      if (!user || user.email !== currentRequest.currentEmail) {
        const staleRequest = new Error("STALE_EMAIL_CHANGE_REQUEST");
        staleRequest.code = "STALE_EMAIL_CHANGE_REQUEST";
        throw staleRequest;
      }

      // Execute transaction-bound operations sequentially. Parallel operations
      // on one MongoDB transaction session have undefined behaviour.
      const existingUser = await User.findOne({
        email: currentRequest.newEmail,
        _id: { $ne: user._id },
      })
        .select("_id")
        .session(session);

      const reporterAuthorization = await ReporterAuthorization.findOne({
        email: currentRequest.newEmail,
      })
        .select("_id")
        .session(session);

      const repairerAuthorization = await RepairerAuthorization.findOne({
        email: currentRequest.newEmail,
      })
        .select("_id")
        .session(session);

      if (existingUser || reporterAuthorization || repairerAuthorization) {
        const reservedEmail = new Error("EMAIL_ALREADY_RESERVED");
        reservedEmail.code = "EMAIL_ALREADY_RESERVED";
        throw reservedEmail;
      }

      if (user.role === "reporter") {
        const authorization = await ReporterAuthorization.findOne({
          registeredUser: user._id,
        }).session(session);

        if (!authorization) {
          const missingAuthorization = new Error("MISSING_REPORTER_AUTHORIZATION");
          missingAuthorization.code = "MISSING_ROLE_AUTHORIZATION";
          throw missingAuthorization;
        }

        authorization.email = currentRequest.newEmail;
        await authorization.save({ session });
      } else if (user.role === "repairer") {
        const authorization = await RepairerAuthorization.findOne({
          registeredUser: user._id,
        }).session(session);

        if (!authorization) {
          const missingAuthorization = new Error("MISSING_REPAIRER_AUTHORIZATION");
          missingAuthorization.code = "MISSING_ROLE_AUTHORIZATION";
          throw missingAuthorization;
        }

        authorization.email = currentRequest.newEmail;
        await authorization.save({ session });
      }

      user.email = currentRequest.newEmail;
      await user.save({ session });

      currentRequest.status = "approved";
      currentRequest.tokenHash = undefined;
      currentRequest.expiresAt = null;
      currentRequest.verifiedAt = new Date();
      await currentRequest.save({ session });
      verifiedUser = publicUser(user);
    });

    await createNotifications([verifiedUser.id], {
      category: "email",
      title: "Email address updated",
      message: "Your new email address has been verified and is now active on your FacilityFix account.",
      targetPath: "/profile",
    });

    return res.json({
      message: "Your FacilityFix email address has been verified and updated.",
      user: verifiedUser,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "That email address has already been claimed. Your current email remains active.",
      });
    }

    if (error.code === "EMAIL_ALREADY_RESERVED") {
      return res.status(409).json({
        message:
          "That email address is no longer available. Your current email remains active.",
      });
    }

    if (
      error.code === "INVALID_VERIFICATION_LINK" ||
      error.code === "STALE_EMAIL_CHANGE_REQUEST"
    ) {
      return res.status(400).json({
        message: "This email verification link is invalid or has expired.",
      });
    }

    if (error.code === "MISSING_ROLE_AUTHORIZATION") {
      return res.status(409).json({
        message:
          "Your account authorization could not be updated. Contact the Facility Manager.",
      });
    }

    console.error("Email verification failed:", error.message);

    return res.status(500).json({
      message: "Unable to verify this email address right now.",
    });
  } finally {
    if (session) await session.endSession();
  }
});

router.use(requireAuth);

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/;

function inboxPreferences(value = {}) {
  const categories = value.notificationCategories || {};
  return {
    defaultView: value.defaultView === "messages" ? "messages" : "notifications",
    notificationCategories: {
      ticketUpdates: categories.ticketUpdates !== false,
      messages: categories.messages !== false,
      profileUpdates: categories.profileUpdates !== false,
      announcements: categories.announcements !== false,
      general: categories.general !== false,
    },
    markMessagesReadOnOpen: value.markMessagesReadOnOpen !== false,
    markNotificationsReadOnOpen: value.markNotificationsReadOnOpen !== false,
    soundEnabled: value.soundEnabled !== false,
  };
}

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username || "",
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    profilePhotoUrl: user.profilePhotoUrl || "",
    preferences: {
      appearance: user.preferences?.appearance || "system",
      defaultWorkspace: user.preferences?.defaultWorkspace || "",
      inbox: inboxPreferences(user.preferences?.inbox),
    },
  };
}

function uploadPhotoBuffer(buffer) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: process.env.CLOUDINARY_PROFILE_FOLDER || "facilityfix/profiles",
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
      },
      (error, result) => {
        if (error) return reject(error);

        if (!result || !result.secure_url || !result.public_id) {
          return reject(new Error("Cloudinary did not return a complete image."));
        }

        resolve(result);
      },
    );

    uploadStream.end(buffer);
  });
}

async function removeCloudinaryPhoto(publicId) {
  if (!publicId || !cloudinaryConfigured) return;

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.error("Profile photo cleanup failed:", error.message);
  }
}

// ========================================
// GET THE SIGNED-IN USER'S PROFILE
// ========================================

router.get("/", async (req, res) => {
  try {
    const [pendingRequest, pendingEmailChange] = await Promise.all([
      ProfilePhotoRequest.findOne({
        user: req.user._id,
        status: "pending",
      }).select("photoUrl status createdAt"),
      EmailChangeRequest.findOne({
        user: req.user._id,
        status: "pending",
      }).select("newEmail stage expiresAt createdAt"),
    ]);

    let activeEmailChange = pendingEmailChange;

    if (
      activeEmailChange?.stage === "verification" &&
      activeEmailChange.expiresAt &&
      activeEmailChange.expiresAt <= new Date()
    ) {
      // Keep this read-only profile endpoint side-effect free.
      // The next email-change request will mark the old request expired.
      activeEmailChange = null;
    }

    return res.json({
      user: publicUser(req.user),
      pendingPhotoRequest: pendingRequest
        ? {
            photoUrl: pendingRequest.photoUrl,
            status: pendingRequest.status,
            requestedAt: pendingRequest.createdAt,
          }
        : null,
      pendingEmailChange: activeEmailChange
        ? {
            email: activeEmailChange.newEmail,
            stage: activeEmailChange.stage,
            expiresAt: activeEmailChange.expiresAt,
            requestedAt: activeEmailChange.createdAt,
          }
        : null,
    });
  } catch (error) {
    console.error("Fetching profile failed:", error.message);

    return res.status(500).json({
      message: "Unable to load your profile.",
    });
  }
});

// ========================================
// UPDATE ACCOUNT PREFERENCES
// ========================================

router.patch("/preferences", async (req, res) => {
  try {
    const body = req.body || {};
    const allowedFields = ["appearance", "defaultWorkspace", "inbox"];
    const submittedFields = Object.keys(body);

    if (
      submittedFields.length === 0 ||
      submittedFields.some((field) => !allowedFields.includes(field))
    ) {
      return res.status(400).json({
        message: "Choose a supported account preference to update.",
      });
    }

    const updates = {};

    if (Object.prototype.hasOwnProperty.call(body, "appearance")) {
      if (!["light", "dark", "system"].includes(body.appearance)) {
        return res.status(400).json({
          message: "Choose Light, Dark or System appearance.",
        });
      }

      updates.appearance = body.appearance;
    }

    if (Object.prototype.hasOwnProperty.call(body, "defaultWorkspace")) {
      const workspacesByRole = {
        manager: [
          "manager-overview",
          "manager-new-tickets",
          "manager-all-tickets",
        ],
        reporter: [
          "reporter-overview",
          "reporter-new-ticket",
          "reporter-my-tickets",
        ],
        repairer: [
          "repairer-overview",
          "repairer-assigned-jobs",
          "repairer-work-history",
        ],
      };

      if (!workspacesByRole[req.user.role]?.includes(body.defaultWorkspace)) {
        return res.status(400).json({
          message: "Choose a start page available in your workspace.",
        });
      }

      updates.defaultWorkspace = body.defaultWorkspace;
    }

    if (Object.prototype.hasOwnProperty.call(body, "inbox")) {
      if (!body.inbox || typeof body.inbox !== "object" || Array.isArray(body.inbox)) {
        return res.status(400).json({
          message: "Choose valid Inbox preferences.",
        });
      }

      const allowedInboxFields = [
        "defaultView",
        "notificationCategories",
        "markMessagesReadOnOpen",
        "markNotificationsReadOnOpen",
        "soundEnabled",
      ];
      const submittedInboxFields = Object.keys(body.inbox);

      if (submittedInboxFields.some((field) => !allowedInboxFields.includes(field))) {
        return res.status(400).json({
          message: "Choose supported Inbox preferences.",
        });
      }

      const nextInbox = inboxPreferences(req.user.preferences?.inbox);

      if (Object.prototype.hasOwnProperty.call(body.inbox, "defaultView")) {
        if (!["messages", "notifications"].includes(body.inbox.defaultView)) {
          return res.status(400).json({
            message: "Choose Messages or Notifications as your default Inbox view.",
          });
        }
        nextInbox.defaultView = body.inbox.defaultView;
      }

      for (const field of ["markMessagesReadOnOpen", "markNotificationsReadOnOpen", "soundEnabled"]) {
        if (Object.prototype.hasOwnProperty.call(body.inbox, field)) {
          if (typeof body.inbox[field] !== "boolean") {
            return res.status(400).json({
              message: "Inbox read preferences must be true or false.",
            });
          }
          nextInbox[field] = body.inbox[field];
        }
      }

      if (Object.prototype.hasOwnProperty.call(body.inbox, "notificationCategories")) {
        const categories = body.inbox.notificationCategories;
        const allowedCategories = [
          "ticketUpdates",
          "messages",
          "profileUpdates",
          "announcements",
          "general",
        ];

        if (!categories || typeof categories !== "object" || Array.isArray(categories) ||
            Object.keys(categories).some((field) => !allowedCategories.includes(field)) ||
            Object.values(categories).some((value) => typeof value !== "boolean")) {
          return res.status(400).json({
            message: "Choose valid Inbox notification categories.",
          });
        }

        nextInbox.notificationCategories = {
          ...nextInbox.notificationCategories,
          ...categories,
        };
      }

      updates.inbox = nextInbox;
    }

    req.user.preferences = req.user.preferences || {};
    Object.assign(req.user.preferences, updates);
    await req.user.save();

    return res.json({
      message: "Your account preferences have been saved.",
      preferences: {
        appearance: req.user.preferences.appearance || "system",
        defaultWorkspace: req.user.preferences.defaultWorkspace || "",
        inbox: inboxPreferences(req.user.preferences.inbox),
      },
    });
  } catch (error) {
    console.error("Updating account preferences failed:", error.message);

    return res.status(500).json({
      message: "Unable to save your account preferences.",
    });
  }
});

// ========================================
// UPDATE NAME AND USERNAME
// ========================================

router.patch("/", async (req, res) => {
  let session;

  try {
    const body = req.body || {};
    const updates = {};

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      const name =
        typeof body.name === "string"
          ? body.name.trim().replace(/\s+/g, " ")
          : "";

      if (!name || name.length > 100) {
        return res.status(400).json({
          message: "Your full name is required and must not exceed 100 characters.",
        });
      }

      updates.name = name;
    }

    if (Object.prototype.hasOwnProperty.call(body, "username")) {
      const username =
        typeof body.username === "string"
          ? body.username.trim().toLowerCase()
          : "";

      if (
        username.length < 3 ||
        username.length > 24 ||
        !USERNAME_PATTERN.test(username)
      ) {
        return res.status(400).json({
          message:
            "Username must be 3–24 characters, start and end with a letter or number, and contain only letters, numbers, dots, underscores or hyphens.",
        });
      }

      updates.username = username;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: "Make at least one profile change before saving.",
      });
    }

    session = await mongoose.startSession();
    let updatedUser = null;

    await session.withTransaction(async () => {
      const account = await User.findById(req.user._id).session(session);

      if (!account) {
        const error = new Error("Your account could not be found.");
        error.statusCode = 404;
        throw error;
      }

      if (updates.username) {
        const existingUsername = await User.findOne({
          username: updates.username,
          _id: { $ne: account._id },
        })
          .select("_id")
          .session(session);

        if (existingUsername) {
          const error = new Error("That username is already in use. Choose another one.");
          error.statusCode = 409;
          throw error;
        }
      }

      Object.assign(account, updates);
      await account.save({ session });

      // Keep the authorization record in sync in the same transaction as the
      // account name, so either both writes commit or neither does.
      if (updates.name && account.role === "reporter") {
        const authorization = await ReporterAuthorization.findOne({
          registeredUser: account._id,
        }).session(session);

        if (authorization) {
          authorization.name = account.name;
          await authorization.save({ session });
        }
      } else if (updates.name && account.role === "repairer") {
        const authorization = await RepairerAuthorization.findOne({
          registeredUser: account._id,
        }).session(session);

        if (authorization) {
          authorization.name = account.name;
          await authorization.save({ session });
        }
      }

      updatedUser = publicUser(account);
    });

    return res.json({
      message: "Your profile has been updated.",
      user: updatedUser,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "That username is already in use. Choose another one.",
      });
    }

    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Updating profile failed:", error.message);

    return res.status(500).json({
      message: "Unable to update your profile.",
    });
  } finally {
    if (session) await session.endSession();
  }
});


// ========================================
// REQUEST A VERIFIED EMAIL CHANGE
// ========================================

router.post("/email-change", async (req, res) => {
  try {
    const newEmail =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!EMAIL_PATTERN.test(newEmail) || newEmail.length > 254) {
      return res.status(400).json({
        message: "Enter a valid email address.",
      });
    }

    if (newEmail === req.user.email) {
      return res.status(400).json({
        message: "That is already your current email address.",
      });
    }

    await EmailChangeRequest.updateMany(
      {
        user: req.user._id,
        status: "pending",
        stage: "verification",
        expiresAt: { $lte: new Date() },
      },
      {
        $set: { status: "expired", expiresAt: null },
        $unset: { tokenHash: "" },
      },
    );

    const existingRequest = await EmailChangeRequest.findOne({
      user: req.user._id,
      status: "pending",
    }).select("_id");

    if (existingRequest) {
      return res.status(409).json({
        message: "You already have an email change request in progress.",
      });
    }

    if (await emailAlreadyReserved(newEmail, req.user._id)) {
      return res.status(409).json({
        message: "That email address is already in use or reserved.",
      });
    }

    const requiresManagerApproval = req.user.role === "repairer";

    if (!requiresManagerApproval && !emailDeliveryConfigured()) {
      return res.status(503).json({
        message:
          "Email verification is not configured yet. Your current email has not been changed.",
      });
    }

    const request = new EmailChangeRequest({
      user: req.user._id,
      currentEmail: req.user.email,
      newEmail,
      stage: requiresManagerApproval ? "manager_approval" : "verification",
      status: "pending",
    });

    let rawToken = null;

    if (!requiresManagerApproval) {
      rawToken = createVerificationToken();
      request.tokenHash = hashVerificationToken(rawToken);
      request.expiresAt = new Date(
        Date.now() + EMAIL_VERIFICATION_MINUTES * 60 * 1000,
      );
    }

    await request.save();

    if (!requiresManagerApproval) {
      try {
        await sendVerificationEmail(newEmail, verificationLink(rawToken));
      } catch (emailError) {
        await request.deleteOne();

        console.error(
          "Sending email verification failed:",
          emailError.code || emailError.message,
        );

        return res.status(503).json({
          message:
            "We could not send the verification email. Your current email remains active. Please try again later.",
        });
      }
    } else {
      await notifyManagers({
        category: "email",
        title: "Repairer email change needs review",
        message: `${req.user.name} has requested to change their email address. Review the request in Email Requests.`,
        targetPath: "/manager/email-change-requests",
      });
    }

    return res.status(201).json({
      message: requiresManagerApproval
        ? "Your new email address has been submitted for Manager approval. Your current email remains active."
        : "A verification link has been sent to your new email address. Your current email remains active until you verify it.",
      pendingEmailChange: {
        email: request.newEmail,
        stage: request.stage,
        expiresAt: request.expiresAt,
        requestedAt: request.createdAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "An email change request is already in progress.",
      });
    }

    console.error("Requesting email change failed:", error.message);

    return res.status(500).json({
      message: "Unable to request an email change.",
    });
  }
});

// ========================================
// UPLOAD OR REQUEST A PROFILE PHOTO
// ========================================

router.post("/photo", uploadProfilePhoto, async (req, res) => {
  let uploadedPublicId = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Choose a JPG, PNG or WebP photo to upload.",
      });
    }

    if (!cloudinaryConfigured) {
      return res.status(503).json({
        message: "Profile photo uploads are not configured yet.",
      });
    }

    const isManager = req.user.role === "manager";

    if (!isManager) {
      const pendingRequest = await ProfilePhotoRequest.findOne({
        user: req.user._id,
        status: "pending",
      }).select("_id");

      if (pendingRequest) {
        return res.status(409).json({
          message:
            "You already have a profile photo waiting for manager approval.",
        });
      }
    }

    const uploadedPhoto = await uploadPhotoBuffer(req.file.buffer);
    uploadedPublicId = uploadedPhoto.public_id;

    if (isManager) {
      const previousPublicId = req.user.profilePhotoPublicId;

      req.user.profilePhotoUrl = uploadedPhoto.secure_url;
      req.user.profilePhotoPublicId = uploadedPhoto.public_id;
      await req.user.save();

      await removeCloudinaryPhoto(previousPublicId);

      return res.json({
        message: "Your profile photo has been updated.",
        user: publicUser(req.user),
      });
    }

    const photoRequest = await ProfilePhotoRequest.create({
      user: req.user._id,
      photoUrl: uploadedPhoto.secure_url,
      photoPublicId: uploadedPhoto.public_id,
    });

    await notifyManagers({
      category: "profile",
      title: "Profile photo awaiting approval",
      message: `${req.user.name} (${req.user.role}) submitted a new profile photo for review.`,
      targetPath: "/manager/profile-photo-requests",
    });

    return res.status(201).json({
      message:
        "Your new profile photo has been submitted for manager approval. Your current photo will remain active until it is approved.",
      pendingPhotoRequest: {
        photoUrl: photoRequest.photoUrl,
        status: photoRequest.status,
        requestedAt: photoRequest.createdAt,
      },
    });
  } catch (error) {
    await removeCloudinaryPhoto(uploadedPublicId);

    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "You already have a profile photo waiting for manager approval.",
      });
    }

    console.error("Profile photo upload failed:", error.message);

    return res.status(500).json({
      message: "Unable to upload your profile photo.",
    });
  }
});


/**
 * Remove the signed-in user's active profile photo.
 * This does not cancel a separate pending replacement request.
 */
router.delete("/photo", async (req, res) => {
  try {
    if (!req.user.profilePhotoUrl && !req.user.profilePhotoPublicId) {
      return res.status(404).json({
        message: "You do not have an active profile photo to remove.",
      });
    }

    const previousPublicId = req.user.profilePhotoPublicId;

    req.user.profilePhotoUrl = "";
    req.user.profilePhotoPublicId = "";
    await req.user.save();

    await removeCloudinaryPhoto(previousPublicId);

    return res.json({
      message: "Your profile photo has been removed.",
      user: publicUser(req.user),
    });
  } catch (error) {
    console.error("Profile photo removal failed:", error.message);

    return res.status(500).json({
      message: "Unable to remove your profile photo.",
    });
  }
});

module.exports = router;
