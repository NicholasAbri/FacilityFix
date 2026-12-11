const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");

const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const User = require("../models/User");
const ProfilePhotoRequest = require("../models/ProfilePhotoRequest");
const { createNotifications } = require("../services/notifications");
const EmailChangeRequest = require("../models/EmailChangeRequest");
const { cloudinary, cloudinaryConfigured } = require("../config/cloudinary");
const {
  emailDeliveryConfigured,
  sendVerificationEmail,
} = require("../services/email");

const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireRole("manager"));

function validNameAndEmail(name, email) {
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    name.trim().length <= 100 &&
    typeof email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

async function invalidateUserSessions(userId) {
  if (!userId) return;

  await User.updateOne(
    { _id: userId },
    { $inc: { tokenVersion: 1 } },
  );
}

// ========================================
// REPORTER MANAGEMENT
// ========================================

// View authorized reporters
router.get("/reporters", async (req, res) => {
  try {
    const reporters = await ReporterAuthorization.find()
      .select("name email isActive registeredUser createdAt")
      .sort({ createdAt: -1 });

    return res.json(
      reporters.map((reporter) => ({
        id: reporter._id.toString(),
        name: reporter.name,
        email: reporter.email,
        isActive: reporter.isActive,
        registered: Boolean(reporter.registeredUser),
        registeredUser: reporter.registeredUser
          ? reporter.registeredUser.toString()
          : null,
        createdAt: reporter.createdAt,
      })),
    );
  } catch (error) {
    console.error("Fetching reporters failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve reporter authorizations.",
    });
  }
});

// Authorize or reactivate a reporter
router.post("/reporters", async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!validNameAndEmail(name, email)) {
      return res.status(400).json({
        message: "A valid name and email are required.",
      });
    }

    const repairerRecord = await RepairerAuthorization.findOne({ email });

    if (repairerRecord) {
      return res.status(409).json({
        message: "This email already has a repairer authorization.",
      });
    }

    const existing = await ReporterAuthorization.findOne({ email });

    if (existing) {
      // A revoked account must sign in again after reactivation.
      if (!existing.isActive && existing.registeredUser) {
        await invalidateUserSessions(existing.registeredUser);
      }

      existing.name = name;
      existing.isActive = true;
      existing.authorizedBy = req.user._id;

      await existing.save();

      if (existing.registeredUser) {
        await User.findByIdAndUpdate(existing.registeredUser, {
          name,
        });
      }

      return res.json({
        message: "Reporter authorization updated.",
        reporter: {
          id: existing._id.toString(),
          name: existing.name,
          email: existing.email,
          isActive: existing.isActive,
          registered: Boolean(existing.registeredUser),
        },
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "An account already exists with this email.",
      });
    }

    const reporter = await ReporterAuthorization.create({
      name,
      email,
      authorizedBy: req.user._id,
    });

    return res.status(201).json({
      message: "Reporter authorized successfully.",
      reporter: {
        id: reporter._id.toString(),
        name: reporter.name,
        email: reporter.email,
        isActive: reporter.isActive,
        registered: false,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This email already has an authorization record.",
      });
    }

    console.error("Authorizing reporter failed:", error.message);

    return res.status(500).json({
      message: "Unable to authorize reporter.",
    });
  }
});

// Revoke reporter access
router.patch("/reporters/:id/revoke", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid reporter authorization ID.",
      });
    }

    const reporter = await ReporterAuthorization.findById(req.params.id);

    if (!reporter) {
      return res.status(404).json({
        message: "Reporter authorization not found.",
      });
    }

    if (reporter.isActive && reporter.registeredUser) {
      await invalidateUserSessions(reporter.registeredUser);
    }

    reporter.isActive = false;
    await reporter.save();

    return res.json({
      message: "Reporter authorization revoked.",
    });
  } catch (error) {
    console.error("Revoking reporter failed:", error.message);

    return res.status(500).json({
      message: "Unable to revoke reporter authorization.",
    });
  }
});

// ========================================
// REPAIRER MANAGEMENT
// ========================================

// View authorized repairers
router.get("/repairers", async (req, res) => {
  try {
    const repairers = await RepairerAuthorization.find()
      .select("name email isActive registeredUser createdAt")
      .sort({ createdAt: -1 });

    return res.json(
      repairers.map((repairer) => ({
        id: repairer._id.toString(),
        name: repairer.name,
        email: repairer.email,
        isActive: repairer.isActive,
        registered: Boolean(repairer.registeredUser),
        registeredUser: repairer.registeredUser
          ? repairer.registeredUser.toString()
          : null,
        createdAt: repairer.createdAt,
      })),
    );
  } catch (error) {
    console.error("Fetching repairers failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve repairer authorizations.",
    });
  }
});

// Authorize, update, or reactivate a repairer
router.post("/repairers", async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!validNameAndEmail(name, email)) {
      return res.status(400).json({
        message: "A valid repairer name and email are required.",
      });
    }

    // An email cannot have both reporter and repairer authorizations.
    const reporterRecord = await ReporterAuthorization.findOne({ email });

    if (reporterRecord) {
      return res.status(409).json({
        message: "This email already has a reporter authorization.",
      });
    }

    const existing = await RepairerAuthorization.findOne({ email });

    if (existing) {
      // A revoked account must sign in again after reactivation.
      if (!existing.isActive && existing.registeredUser) {
        await invalidateUserSessions(existing.registeredUser);
      }

      existing.name = name;
      existing.isActive = true;
      existing.authorizedBy = req.user._id;

      await existing.save();

      // Keep an already-registered repairer's public name synchronized.
      if (existing.registeredUser) {
        await User.findByIdAndUpdate(existing.registeredUser, {
          name,
        });
      }

      return res.json({
        message: "Repairer authorization updated successfully.",
        repairer: {
          id: existing._id.toString(),
          name: existing.name,
          email: existing.email,
          isActive: existing.isActive,
          registered: Boolean(existing.registeredUser),
          registeredUser: existing.registeredUser
            ? existing.registeredUser.toString()
            : null,
        },
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "An account already exists with this email.",
      });
    }

    const repairer = await RepairerAuthorization.create({
      name,
      email,
      authorizedBy: req.user._id,
    });

    return res.status(201).json({
      message: "Repairer authorized successfully.",
      repairer: {
        id: repairer._id.toString(),
        name: repairer.name,
        email: repairer.email,
        isActive: repairer.isActive,
        registered: false,
        registeredUser: null,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This email already has an authorization record.",
      });
    }

    console.error("Authorizing repairer failed:", error.message);

    return res.status(500).json({
      message: "Unable to authorize repairer.",
    });
  }
});

// Revoke repairer access
router.patch("/repairers/:id/revoke", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid repairer authorization ID.",
      });
    }

    const repairer = await RepairerAuthorization.findById(req.params.id);

    if (!repairer) {
      return res.status(404).json({
        message: "Repairer authorization not found.",
      });
    }

    if (repairer.isActive && repairer.registeredUser) {
      await invalidateUserSessions(repairer.registeredUser);
    }

    repairer.isActive = false;
    await repairer.save();

    return res.json({
      message: "Repairer authorization revoked.",
    });
  } catch (error) {
    console.error("Revoking repairer failed:", error.message);

    return res.status(500).json({
      message: "Unable to revoke repairer authorization.",
    });
  }
});


// ========================================
// REPAIRER EMAIL CHANGE APPROVALS
// ========================================

function hashEmailToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createEmailToken() {
  return crypto.randomBytes(32).toString("hex");
}

function emailVerificationLink(token) {
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(
    /\/+$/,
    "",
  );
  return `${clientUrl}/verify-email?token=${encodeURIComponent(token)}`;
}

async function emailAddressIsReserved(email, userId) {
  const [existingUser, reporterAuthorization, repairerAuthorization] =
    await Promise.all([
      User.findOne({ email, _id: { $ne: userId } }).select("_id"),
      ReporterAuthorization.findOne({ email }).select("_id"),
      RepairerAuthorization.findOne({ email }).select("_id"),
    ]);

  return Boolean(
    existingUser || reporterAuthorization || repairerAuthorization,
  );
}

router.get("/email-change-requests", async (req, res) => {
  try {
    const requests = await EmailChangeRequest.find({
      status: "pending",
      stage: "manager_approval",
    })
      .populate("user", "name username email role")
      .sort({ createdAt: 1 });

    return res.json(
      requests
        .filter((request) => request.user?.role === "repairer")
        .map((request) => ({
          id: request._id.toString(),
          currentEmail: request.currentEmail,
          newEmail: request.newEmail,
          requestedAt: request.createdAt,
          user: {
            id: request.user._id.toString(),
            name: request.user.name,
            username: request.user.username || "",
            email: request.user.email,
            role: request.user.role,
          },
        })),
    );
  } catch (error) {
    console.error("Fetching email change requests failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve email change requests.",
    });
  }
});

router.patch("/email-change-requests/:id", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid email change request ID.",
      });
    }

    const decision =
      typeof req.body?.decision === "string"
        ? req.body.decision.trim().toLowerCase()
        : "";

    if (!["approve", "reject"].includes(decision)) {
      return res.status(400).json({
        message: "Choose approve or reject.",
      });
    }

    const request = await EmailChangeRequest.findOne({
      _id: req.params.id,
      status: "pending",
      stage: "manager_approval",
    });

    if (!request) {
      return res.status(404).json({
        message: "This pending email change request could not be found.",
      });
    }

    const repairer = await User.findById(request.user);

    if (
      !repairer ||
      repairer.role !== "repairer" ||
      repairer.email !== request.currentEmail
    ) {
      return res.status(409).json({
        message: "This repairer email change request is no longer valid.",
      });
    }

    if (decision === "reject") {
      request.status = "rejected";
      request.reviewedBy = req.user._id;
      request.reviewedAt = new Date();
      await request.save();

      await createNotifications([repairer._id], {
        category: "email",
        title: "Email change request rejected",
        message: "The Facility Manager did not approve your requested email change. Your current email address remains active.",
        targetPath: "/profile",
      });

      return res.json({
        message: "The Repairer's email change request has been rejected.",
      });
    }

    if (!emailDeliveryConfigured()) {
      return res.status(503).json({
        message:
          "Email delivery is not configured. The request has not been approved.",
      });
    }

    if (await emailAddressIsReserved(request.newEmail, repairer._id)) {
      return res.status(409).json({
        message:
          "That email address is no longer available. Ask the Repairer to submit another address.",
      });
    }

    const rawToken = createEmailToken();
    request.tokenHash = hashEmailToken(rawToken);
    request.expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    request.stage = "verification";
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    await request.save();

    try {
      await sendVerificationEmail(
        request.newEmail,
        emailVerificationLink(rawToken),
      );
    } catch (emailError) {
      request.tokenHash = undefined;
      request.expiresAt = null;
      request.stage = "manager_approval";
      request.reviewedBy = null;
      request.reviewedAt = null;
      await request.save();

      console.error(
        "Sending repairer email verification failed:",
        emailError.code || emailError.message,
      );

      return res.status(503).json({
        message:
          "The verification email could not be sent. The request remains pending for approval.",
      });
    }

    await createNotifications([repairer._id], {
      category: "email",
      title: "Email change request approved",
      message: "The Facility Manager approved your new email address. Check that inbox for the verification link; your current email remains active until verification is completed.",
      targetPath: "/profile",
    });

    return res.json({
      message:
        "Request approved. A verification link has been sent to the Repairer's new email address. The current email remains active until verification.",
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This email change request is already being processed.",
      });
    }

    console.error("Reviewing email change request failed:", error.message);

    return res.status(500).json({
      message: "Unable to review this email change request.",
    });
  }
});

// ========================================
// PROFILE PHOTO APPROVALS
// ========================================

async function removeProfilePhoto(publicId) {
  if (!publicId || !cloudinaryConfigured) return;

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.error("Profile photo cleanup failed:", error.message);
  }
}

// List pending Reporter and Repairer profile photo requests.
router.get("/profile-photo-requests", async (req, res) => {
  try {
    const requests = await ProfilePhotoRequest.find({ status: "pending" })
      .populate("user", "name username email role profilePhotoUrl")
      .sort({ createdAt: 1 });

    return res.json(
      requests
        .filter((request) => request.user)
        .map((request) => ({
          id: request._id.toString(),
          photoUrl: request.photoUrl,
          status: request.status,
          requestedAt: request.createdAt,
          user: {
            id: request.user._id.toString(),
            name: request.user.name,
            username: request.user.username || "",
            email: request.user.email,
            role: request.user.role,
            profilePhotoUrl: request.user.profilePhotoUrl || "",
          },
        })),
    );
  } catch (error) {
    console.error("Fetching profile photo requests failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve profile photo requests.",
    });
  }
});

// Approve or reject a pending profile photo request.
router.patch("/profile-photo-requests/:id", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid profile photo request ID.",
      });
    }

    const decision =
      typeof req.body?.decision === "string"
        ? req.body.decision.trim().toLowerCase()
        : "";

    if (!["approve", "reject"].includes(decision)) {
      return res.status(400).json({
        message: "Choose approve or reject.",
      });
    }

    const photoRequest = await ProfilePhotoRequest.findById(req.params.id);

    if (!photoRequest || photoRequest.status !== "pending") {
      return res.status(404).json({
        message: "This pending profile photo request could not be found.",
      });
    }

    const account = await User.findById(photoRequest.user);

    if (!account || !["reporter", "repairer"].includes(account.role)) {
      return res.status(409).json({
        message: "This profile photo request is no longer eligible for review.",
      });
    }

    const previousPublicId = account.profilePhotoPublicId;

    if (decision === "approve") {
      account.profilePhotoUrl = photoRequest.photoUrl;
      account.profilePhotoPublicId = photoRequest.photoPublicId;
      await account.save();

      photoRequest.status = "approved";
    } else {
      photoRequest.status = "rejected";
    }

    photoRequest.reviewedBy = req.user._id;
    photoRequest.reviewedAt = new Date();
    await photoRequest.save();

    if (decision === "approve") {
      if (previousPublicId !== photoRequest.photoPublicId) {
        await removeProfilePhoto(previousPublicId);
      }
    } else {
      await removeProfilePhoto(photoRequest.photoPublicId);
    }

    await createNotifications([account._id], {
      category: "profile",
      title: decision === "approve"
        ? "Profile photo approved"
        : "Profile photo request not approved",
      message: decision === "approve"
        ? "The Facility Manager approved your new profile photo. It is now active on your FacilityFix account."
        : "The Facility Manager did not approve your requested profile photo. Your existing profile photo remains active.",
      targetPath: "/profile",
    });

    return res.json({
      message:
        decision === "approve"
          ? "The new profile photo has been approved."
          : "The profile photo request has been rejected.",
      decision,
      userId: account._id.toString(),
    });
  } catch (error) {
    console.error("Reviewing profile photo request failed:", error.message);

    return res.status(500).json({
      message: "Unable to review this profile photo request.",
    });
  }
});

module.exports = router;
