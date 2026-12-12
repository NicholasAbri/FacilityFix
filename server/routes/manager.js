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
const { withFacilityManagementAudit } = require("../services/facilityAudit");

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

async function invalidateUserSessions(userId, session) {
  if (!userId) return;

  await User.updateOne(
    { _id: userId },
    { $inc: { tokenVersion: 1 } },
    session ? { session } : {},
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
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email =
      typeof req.body?.email === "string"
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
      if (existing.isActive && existing.name === name) {
        return res.json({
          message: "Reporter authorization is already up to date.",
          reporter: {
            id: existing._id.toString(),
            name: existing.name,
            email: existing.email,
            isActive: existing.isActive,
            registered: Boolean(existing.registeredUser),
          },
        });
      }

      const previousName = existing.name;
      const previousIsActive = existing.isActive;
      const event = {
        action: previousIsActive
          ? "reporter_authorization_updated"
          : "reporter_access_reactivated",
        targetType: "reporter_authorization",
        targetId: existing._id.toString(),
        targetName: name,
        changes: [
          ...(previousName !== name
            ? [{ field: "name", before: previousName, after: name }]
            : []),
          ...(!previousIsActive
            ? [{ field: "accessStatus", before: "revoked", after: "active" }]
            : []),
        ],
      };

      const updated = await withFacilityManagementAudit(req.user, event, async (session) => {
        const current = await ReporterAuthorization.findById(existing._id).session(session);
        if (!current) {
          const error = new Error("Reporter authorization no longer exists.");
          error.status = 409;
          throw error;
        }

        if (!current.isActive && current.registeredUser) {
          await invalidateUserSessions(current.registeredUser, session);
        }

        current.name = name;
        current.isActive = true;
        current.authorizedBy = req.user._id;
        await current.save({ session });

        if (current.registeredUser) {
          await User.findByIdAndUpdate(
            current.registeredUser,
            { name },
            { session },
          );
        }

        return current;
      });

      return res.json({
        message: previousIsActive
          ? "Reporter authorization updated."
          : "Reporter access reactivated. The Reporter must sign in again.",
        reporter: {
          id: updated._id.toString(),
          name: updated.name,
          email: updated.email,
          isActive: updated.isActive,
          registered: Boolean(updated.registeredUser),
        },
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        message: "An account already exists with this email.",
      });
    }

    const event = {
      action: "reporter_authorized",
      targetType: "reporter_authorization",
      targetName: name,
      changes: [
        { field: "name", before: null, after: name },
        { field: "accessStatus", before: null, after: "active" },
      ],
    };

    const [reporter] = await withFacilityManagementAudit(req.user, event, async (session) => {
      const created = await ReporterAuthorization.create(
        [{ name, email, authorizedBy: req.user._id }],
        { session },
      );
      event.targetId = created[0]._id.toString();
      return created;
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
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to authorize reporter.",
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

    if (!reporter.isActive) {
      return res.json({ message: "Reporter authorization is already revoked." });
    }

    await withFacilityManagementAudit(req.user, {
      action: "reporter_access_revoked",
      targetType: "reporter_authorization",
      targetId: reporter._id.toString(),
      targetName: reporter.name,
      changes: [{ field: "accessStatus", before: "active", after: "revoked" }],
    }, async (session) => {
      const current = await ReporterAuthorization.findOne({
        _id: reporter._id,
        isActive: true,
      }).session(session);

      if (!current) {
        const error = new Error("Reporter authorization has already changed. Refresh the list.");
        error.status = 409;
        throw error;
      }

      if (current.registeredUser) {
        await invalidateUserSessions(current.registeredUser, session);
      }

      current.isActive = false;
      await current.save({ session });
    });

    return res.json({
      message: "Reporter authorization revoked. Existing sessions have been invalidated.",
    });
  } catch (error) {
    console.error("Revoking reporter failed:", error.message);
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to revoke reporter authorization.",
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
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!validNameAndEmail(name, email)) {
      return res.status(400).json({
        message: "A valid repairer name and email are required.",
      });
    }

    const reporterRecord = await ReporterAuthorization.findOne({ email });
    if (reporterRecord) {
      return res.status(409).json({
        message: "This email already has a reporter authorization.",
      });
    }

    const existing = await RepairerAuthorization.findOne({ email });

    if (existing) {
      if (existing.isActive && existing.name === name) {
        return res.json({
          message: "Repairer authorization is already up to date.",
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

      const previousName = existing.name;
      const previousIsActive = existing.isActive;
      const event = {
        action: previousIsActive
          ? "repairer_authorization_updated"
          : "repairer_access_reactivated",
        targetType: "repairer_authorization",
        targetId: existing._id.toString(),
        targetName: name,
        changes: [
          ...(previousName !== name
            ? [{ field: "name", before: previousName, after: name }]
            : []),
          ...(!previousIsActive
            ? [{ field: "accessStatus", before: "revoked", after: "active" }]
            : []),
        ],
      };

      const updated = await withFacilityManagementAudit(req.user, event, async (session) => {
        const current = await RepairerAuthorization.findById(existing._id).session(session);
        if (!current) {
          const error = new Error("Repairer authorization no longer exists.");
          error.status = 409;
          throw error;
        }

        if (!current.isActive && current.registeredUser) {
          await invalidateUserSessions(current.registeredUser, session);
        }

        current.name = name;
        current.isActive = true;
        current.authorizedBy = req.user._id;
        await current.save({ session });

        if (current.registeredUser) {
          await User.findByIdAndUpdate(
            current.registeredUser,
            { name },
            { session },
          );
        }

        return current;
      });

      return res.json({
        message: previousIsActive
          ? "Repairer authorization updated successfully."
          : "Repairer access reactivated. The Repairer must sign in again.",
        repairer: {
          id: updated._id.toString(),
          name: updated.name,
          email: updated.email,
          isActive: updated.isActive,
          registered: Boolean(updated.registeredUser),
          registeredUser: updated.registeredUser
            ? updated.registeredUser.toString()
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

    const event = {
      action: "repairer_authorized",
      targetType: "repairer_authorization",
      targetName: name,
      changes: [
        { field: "name", before: null, after: name },
        { field: "accessStatus", before: null, after: "active" },
      ],
    };

    const [repairer] = await withFacilityManagementAudit(req.user, event, async (session) => {
      const created = await RepairerAuthorization.create(
        [{ name, email, authorizedBy: req.user._id }],
        { session },
      );
      event.targetId = created[0]._id.toString();
      return created;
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
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to authorize repairer.",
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

    if (!repairer.isActive) {
      return res.json({ message: "Repairer authorization is already revoked." });
    }

    await withFacilityManagementAudit(req.user, {
      action: "repairer_access_revoked",
      targetType: "repairer_authorization",
      targetId: repairer._id.toString(),
      targetName: repairer.name,
      changes: [{ field: "accessStatus", before: "active", after: "revoked" }],
    }, async (session) => {
      const current = await RepairerAuthorization.findOne({
        _id: repairer._id,
        isActive: true,
      }).session(session);

      if (!current) {
        const error = new Error("Repairer authorization has already changed. Refresh the list.");
        error.status = 409;
        throw error;
      }

      if (current.registeredUser) {
        await invalidateUserSessions(current.registeredUser, session);
      }

      current.isActive = false;
      await current.save({ session });
    });

    return res.json({
      message: "Repairer authorization revoked. Existing sessions have been invalidated.",
    });
  } catch (error) {
    console.error("Revoking repairer failed:", error.message);
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to revoke repairer authorization.",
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

async function emailAddressIsReserved(email, userId, session = null) {
  const existingUserQuery = User.findOne({
    email,
    _id: { $ne: userId },
  }).select("_id");
  const existingUser = session
    ? await existingUserQuery.session(session)
    : await existingUserQuery;

  const reporterQuery = ReporterAuthorization.findOne({ email }).select("_id");
  const reporterAuthorization = session
    ? await reporterQuery.session(session)
    : await reporterQuery;

  const repairerQuery = RepairerAuthorization.findOne({ email }).select("_id");
  const repairerAuthorization = session
    ? await repairerQuery.session(session)
    : await repairerQuery;

  return Boolean(existingUser || reporterAuthorization || repairerAuthorization);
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
  let rawToken = null;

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

    if (decision === "approve" && !emailDeliveryConfigured()) {
      return res.status(503).json({
        message:
          "Email delivery is not configured. The request has not been approved.",
      });
    }

    if (decision === "approve") {
      rawToken = createEmailToken();
    }

    const auditEvent = {
      action: decision === "approve"
        ? "repairer_email_change_approved"
        : "repairer_email_change_rejected",
      targetType: "email_change_request",
      targetId: req.params.id,
      changes: decision === "approve"
        ? [
            {
              field: "requestStage",
              before: "manager_approval",
              after: "verification",
            },
          ]
        : [
            {
              field: "requestStatus",
              before: "pending",
              after: "rejected",
            },
          ],
    };

    const review = await withFacilityManagementAudit(
      req.user,
      auditEvent,
      async (session) => {
        const request = await EmailChangeRequest.findOne({
          _id: req.params.id,
          status: "pending",
          stage: "manager_approval",
        }).session(session);

        if (!request) {
          const error = new Error("This pending email change request could not be found.");
          error.statusCode = 404;
          throw error;
        }

        const repairer = await User.findById(request.user).session(session);

        if (
          !repairer ||
          repairer.role !== "repairer" ||
          repairer.email !== request.currentEmail
        ) {
          const error = new Error("This repairer email change request is no longer valid.");
          error.statusCode = 409;
          throw error;
        }

        auditEvent.targetName = repairer.name;

        if (decision === "reject") {
          request.status = "rejected";
          request.reviewedBy = req.user._id;
          request.reviewedAt = new Date();
          await request.save({ session });

          return {
            userId: repairer._id.toString(),
            userName: repairer.name,
            newEmail: request.newEmail,
          };
        }

        if (await emailAddressIsReserved(request.newEmail, repairer._id, session)) {
          const error = new Error(
            "That email address is no longer available. Ask the Repairer to submit another address.",
          );
          error.statusCode = 409;
          throw error;
        }

        request.tokenHash = hashEmailToken(rawToken);
        request.expiresAt = new Date(Date.now() + 30 * 60 * 1000);
        request.stage = "verification";
        request.reviewedBy = req.user._id;
        request.reviewedAt = new Date();
        await request.save({ session });

        return {
          userId: repairer._id.toString(),
          userName: repairer.name,
          newEmail: request.newEmail,
        };
      },
    );

    if (decision === "reject") {
      try {
        await createNotifications([review.userId], {
          category: "email",
          title: "Email change request rejected",
          message: "The Facility Manager did not approve your requested email change. Your current email address remains active.",
          targetPath: "/profile",
        });
      } catch (notificationError) {
        console.error("Email change rejection notification failed:", notificationError.message);
      }

      return res.json({
        message: "The Repairer's email change request has been rejected.",
      });
    }

    try {
      await sendVerificationEmail(
        review.newEmail,
        emailVerificationLink(rawToken),
      );
    } catch (emailError) {
      // Delivery is external to MongoDB. Restore the request to the Manager
      // queue and append a second audit event explaining why verification did
      // not proceed. The current account email remains unchanged.
      await withFacilityManagementAudit(
        req.user,
        {
          action: "repairer_email_verification_delivery_failed",
          targetType: "email_change_request",
          targetId: req.params.id,
          targetName: review.userName,
          changes: [
            {
              field: "requestStage",
              before: "verification",
              after: "manager_approval",
            },
          ],
        },
        async (session) => {
          const request = await EmailChangeRequest.findOne({
            _id: req.params.id,
            status: "pending",
            stage: "verification",
            tokenHash: hashEmailToken(rawToken),
          })
            .select("+tokenHash")
            .session(session);

          if (!request) {
            const error = new Error(
              "The email request changed before its failed delivery could be recorded.",
            );
            error.statusCode = 409;
            throw error;
          }

          request.tokenHash = undefined;
          request.expiresAt = null;
          request.stage = "manager_approval";
          request.reviewedBy = null;
          request.reviewedAt = null;
          await request.save({ session });
        },
      );

      console.error(
        "Sending repairer email verification failed:",
        emailError.code || emailError.message,
      );

      return res.status(503).json({
        message:
          "The verification email could not be sent. The request remains pending for approval.",
      });
    }

    try {
      await createNotifications([review.userId], {
        category: "email",
        title: "Email change request approved",
        message: "The Facility Manager approved your new email address. Check that inbox for the verification link; your current email remains active until verification is completed.",
        targetPath: "/profile",
      });
    } catch (notificationError) {
      console.error("Email change approval notification failed:", notificationError.message);
    }

    return res.json({
      message:
        "Request approved. A verification link has been sent to the Repairer's new email address. The current email remains active until verification.",
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }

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

    const auditEvent = {
      action: decision === "approve"
        ? "profile_photo_approved"
        : "profile_photo_rejected",
      targetType: "profile_photo_request",
      targetId: req.params.id,
      changes: [
        {
          field: "requestStatus",
          before: "pending",
          after: decision === "approve" ? "approved" : "rejected",
        },
        ...(decision === "approve"
          ? [{
              field: "activeProfilePhoto",
              before: "previous approved photo or default avatar",
              after: "requested photo",
            }]
          : []),
      ],
    };

    const review = await withFacilityManagementAudit(
      req.user,
      auditEvent,
      async (session) => {
        const photoRequest = await ProfilePhotoRequest.findOne({
          _id: req.params.id,
          status: "pending",
        }).session(session);

        if (!photoRequest) {
          const error = new Error("This pending profile photo request could not be found.");
          error.statusCode = 404;
          throw error;
        }

        const account = await User.findById(photoRequest.user).session(session);

        if (!account || !["reporter", "repairer"].includes(account.role)) {
          const error = new Error("This profile photo request is no longer eligible for review.");
          error.statusCode = 409;
          throw error;
        }

        auditEvent.targetName = account.name;
        const previousPublicId = account.profilePhotoPublicId || "";
        const requestedPublicId = photoRequest.photoPublicId;

        if (decision === "approve") {
          account.profilePhotoUrl = photoRequest.photoUrl;
          account.profilePhotoPublicId = requestedPublicId;
          await account.save({ session });
          photoRequest.status = "approved";
        } else {
          photoRequest.status = "rejected";
        }

        photoRequest.reviewedBy = req.user._id;
        photoRequest.reviewedAt = new Date();
        await photoRequest.save({ session });

        return {
          userId: account._id.toString(),
          userName: account.name,
          previousPublicId,
          requestedPublicId,
        };
      },
    );

    // Cloudinary cleanup is deliberately outside the database transaction.
    // A storage-provider failure must not roll back an approved/rejected decision.
    if (decision === "approve") {
      if (review.previousPublicId !== review.requestedPublicId) {
        await removeProfilePhoto(review.previousPublicId);
      }
    } else {
      await removeProfilePhoto(review.requestedPublicId);
    }

    try {
      await createNotifications([review.userId], {
        category: "profile",
        title: decision === "approve"
          ? "Profile photo approved"
          : "Profile photo request not approved",
        message: decision === "approve"
          ? "The Facility Manager approved your new profile photo. It is now active on your FacilityFix account."
          : "The Facility Manager did not approve your requested profile photo. Your existing profile photo remains active.",
        targetPath: "/profile",
      });
    } catch (notificationError) {
      console.error("Profile photo decision notification failed:", notificationError.message);
    }

    return res.json({
      message:
        decision === "approve"
          ? "The new profile photo has been approved."
          : "The profile photo request has been rejected.",
      decision,
      userId: review.userId,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: "This profile photo request is already being reviewed.",
      });
    }

    console.error("Reviewing profile photo request failed:", error.message);

    return res.status(500).json({
      message: "Unable to review this profile photo request.",
    });
  }
});

module.exports = router;
