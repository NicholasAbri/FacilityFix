const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("crypto");

const User = require("../models/User");
const Session = require("../models/Session");
const { SESSION_IDLE_TIMEOUT_MS, SESSION_WARNING_BEFORE_MS } = require("../constants/session");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const ReporterAccessRequest = require("../models/ReporterAccessRequest");

const { requireAuth } = require("../middleware/auth");
const { createNotifications, notifyManagers } = require("../services/notifications");

const router = express.Router();

function normalizeName(name) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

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
  };
}

// ========================================
// REPORTER: REQUEST ACCOUNT ACCESS
// ========================================

router.post("/reporter-requests", async (req, res) => {
  try {
    const body = req.body || {};

    const name =
      typeof body.name === "string"
        ? body.name.trim().replace(/\s+/g, " ")
        : "";

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    const password = body.password;

    if (!name || name.length > 100) {
      return res.status(400).json({
        message: "Enter your full name (maximum 100 characters).",
      });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        message: "Enter a valid email address.",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        message:
          "Your password must be at least 8 characters and no more than 72 bytes.",
      });
    }

    // Prevent duplicate accounts.
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message:
          "An account already exists with this email. Contact the manager if you need your access restored.",
      });
    }

    // Preserve the existing Repairer registration process.
    const repairerAuthorization = await RepairerAuthorization.findOne({
      email,
    });

    if (repairerAuthorization) {
      return res.status(409).json({
        message:
          "This email already has a repairer authorization. Please use the existing Repairer registration option.",
      });
    }

    // Preserve unused legacy Reporter authorisations.
    const reporterAuthorization = await ReporterAuthorization.findOne({
      email,
      isActive: true,
      registeredUser: null,
    });

    if (reporterAuthorization) {
      if (normalizeName(name) !== normalizeName(reporterAuthorization.name)) {
        return res.status(400).json({
          message:
            "Your name does not match the name authorised by your manager.",
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);

      let user = null;
      const registrationSession = await mongoose.startSession();

      try {
        await registrationSession.withTransaction(async () => {
          const currentAuthorization = await ReporterAuthorization.findOne({
            email,
            isActive: true,
            registeredUser: null,
          }).session(registrationSession);

          if (!currentAuthorization) {
            const error = new Error(
              "This Reporter authorization has already been used or is no longer active.",
            );
            error.statusCode = 409;
            throw error;
          }

          const duplicateUser = await User.findOne({ email }).session(registrationSession);
          if (duplicateUser) {
            const error = new Error("An account already exists with this email.");
            error.statusCode = 409;
            throw error;
          }

          const conflictingRepairerAuthorization = await RepairerAuthorization.findOne({
            email,
          }).session(registrationSession);

          if (conflictingRepairerAuthorization) {
            const error = new Error(
              "This email already has a repairer authorization. Please use the existing Repairer registration option.",
            );
            error.statusCode = 409;
            throw error;
          }

          const [createdUser] = await User.create(
            [{
              name: currentAuthorization.name,
              email,
              passwordHash,
              role: "reporter",
              isActive: true,
            }],
            { session: registrationSession },
          );

          currentAuthorization.registeredUser = createdUser._id;
          await currentAuthorization.save({ session: registrationSession });
          user = createdUser;
        });
      } finally {
        await registrationSession.endSession();
      }

      try {
        await createNotifications([user._id], {
          category: "access",
          title: "Welcome to FacilityFix",
          message: "Your Reporter account is ready. You can use your FacilityFix workspace to submit and track maintenance reports.",
          targetPath: "/report/overview",
        });
      } catch (notificationError) {
        console.error("Reporter welcome notification failed:", notificationError.message);
      }

      return res.status(201).json({
        message:
          "Your previously authorised Reporter account has been created. You can now log in.",
        registeredImmediately: true,
      });
    }

    // Check for an existing pending request.
    const existingRequest = await ReporterAccessRequest.findOne({
      email,
      status: "pending",
    });

    if (existingRequest) {
      return res.status(409).json({
        message:
          "You already have a pending access request. Please wait for the manager to review it.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await ReporterAccessRequest.create({
      name,
      email,
      passwordHash,
      status: "pending",
    });

    try {
      await notifyManagers({
        category: "access",
        title: "New Reporter access request",
        message: `${name} has requested access to FacilityFix as a Reporter. Review the request in Reporter Management.`,
        targetPath: "/manager/reporters",
      });
    } catch (notificationError) {
      console.error("New Reporter request notification failed:", notificationError.message);
    }

    return res.status(201).json({
      message:
        "Your access request has been submitted successfully. You can log in once the manager approves your request.",
      registeredImmediately: false,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "A pending access request or account already exists for this email.",
      });
    }

    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Reporter access request failed:", error.message);

    return res.status(500).json({
      message: "Unable to submit your access request.",
    });
  }
});

// ========================================
// REPORTER: CHECK ACCESS-REQUEST STATUS
// ========================================

router.post("/reporter-request-status", async (req, res) => {
  try {
    const body = req.body || {};
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body.password;

    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        message: "Enter the email and password used for your access request.",
      });
    }

    // Use the newest request for this email, including any later resubmission.
    const request = await ReporterAccessRequest.findOne({ email })
      .sort({ createdAt: -1 })
      .select("+passwordHash");

    if (!request) {
      return res.status(401).json({
        message:
          "We could not verify a matching request with those details. Check your email and password and try again.",
      });
    }

    let passwordMatches = false;

    if (request.status === "approved") {
      // Approval removes the request hash after creating the Reporter account.
      const user = await User.findOne({
        email,
        role: "reporter",
      }).select("+passwordHash");

      passwordMatches = Boolean(
        user?.passwordHash &&
          (await bcrypt.compare(password, user.passwordHash)),
      );
    } else {
      // Pending and rejected requests retain their original password hash.
      passwordMatches = Boolean(
        request.passwordHash &&
          (await bcrypt.compare(password, request.passwordHash)),
      );
    }

    if (!passwordMatches) {
      return res.status(401).json({
        message:
          "We could not verify a matching request with those details. Check your email and password and try again.",
      });
    }

    return res.json({
      status: request.status,
      createdAt: request.createdAt,
      reviewedAt: request.reviewedAt,
    });
  } catch (error) {
    console.error("Checking reporter access status failed:", error.message);

    return res.status(500).json({
      message: "Unable to check your access-request status right now.",
    });
  }
});

// ========================================
// REGISTER AN AUTHORIZED REPORTER OR REPAIRER
// ========================================

router.post("/register", async (req, res) => {
  try {
    const body = req.body || {};

    const name =
      typeof body.name === "string"
        ? body.name.trim().replace(/\s+/g, " ")
        : "";

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    const password = body.password;

    if (!name || name.length > 100) {
      return res.status(400).json({
        message:
          "Your full name is required and must not exceed 100 characters.",
      });
    }

    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        message: "Enter a valid email and a password of at least 8 characters and no more than 72 bytes.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const registrationSession = await mongoose.startSession();
    let user = null;
    let role = null;

    try {
      await registrationSession.withTransaction(async () => {
        // Re-read both role authorizations inside the transaction. Linking the
        // new account and consuming its authorization must commit atomically.
        const reporterAuthorization = await ReporterAuthorization.findOne({
          email,
        }).session(registrationSession);
        const repairerAuthorization = await RepairerAuthorization.findOne({
          email,
        }).session(registrationSession);

        const reporterActive = reporterAuthorization?.isActive === true;
        const repairerActive = repairerAuthorization?.isActive === true;

        if (reporterActive && repairerActive) {
          const error = new Error(
            "This email has multiple active authorizations. Contact the manager.",
          );
          error.statusCode = 409;
          throw error;
        }

        let authorization = null;
        let selectedRole = null;

        if (reporterActive) {
          authorization = reporterAuthorization;
          selectedRole = "reporter";
        } else if (repairerActive) {
          authorization = repairerAuthorization;
          selectedRole = "repairer";
        } else {
          const error = new Error("This email has not been authorized to register.");
          error.statusCode = 403;
          throw error;
        }

        if (normalizeName(name) !== normalizeName(authorization.name)) {
          const error = new Error(
            "Your full name does not match the name authorized by your manager. Please contact your manager to correct the authorization.",
          );
          error.statusCode = 400;
          throw error;
        }

        const existingUser = await User.findOne({ email }).session(registrationSession);
        if (existingUser) {
          const error = new Error("An account already exists for this email.");
          error.statusCode = 409;
          throw error;
        }

        if (authorization.registeredUser) {
          const error = new Error(
            "This authorization has already been used to register an account.",
          );
          error.statusCode = 409;
          throw error;
        }

        const [createdUser] = await User.create(
          [{
            name: authorization.name,
            email,
            passwordHash,
            role: selectedRole,
          }],
          { session: registrationSession },
        );

        authorization.registeredUser = createdUser._id;
        await authorization.save({ session: registrationSession });

        user = createdUser;
        role = selectedRole;
      });
    } finally {
      await registrationSession.endSession();
    }

    try {
      await createNotifications([user._id], {
        category: "access",
        title: "Welcome to FacilityFix",
        message: `Your ${role} account is ready. You can use your FacilityFix workspace to manage your ${role === "reporter" ? "maintenance reports" : "assigned maintenance jobs"}.`,
        targetPath: role === "reporter" ? "/report/overview" : "/repairer/overview",
      });
    } catch (notificationError) {
      console.error("Account welcome notification failed:", notificationError.message);
    }

    return res.status(201).json({
      message: `${role} registration successful. You can now log in.`,
      user: {
        id: user._id,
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
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "An account or authorization already exists for this email.",
      });
    }

    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Registration failed:", error.message);

    return res.status(500).json({
      message: "Unable to register account.",
    });
  }
});

// ========================================
// LOGIN
// ========================================

router.post("/login", async (req, res) => {
  try {
    const body = req.body || {};

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    const password = body.password;

    if (!email || typeof password !== "string") {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const user = await User.findOne({ email }).select("+passwordHash");

    if (!user || !user.isActive) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    // Check current Reporter authorization.
    if (user.role === "reporter") {
      const authorization = await ReporterAuthorization.findOne({
        email: user.email,
        registeredUser: user._id,
        isActive: true,
      });

      if (!authorization) {
        return res.status(403).json({
          message: "Your reporter access is inactive or has been revoked.",
        });
      }
    }

    // Check current Repairer authorization.
    if (user.role === "repairer") {
      const authorization = await RepairerAuthorization.findOne({
        email: user.email,
        registeredUser: user._id,
        isActive: true,
      });

      if (!authorization) {
        return res.status(403).json({
          message: "Your repairer access is inactive or has been revoked.",
        });
      }
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const tokenVersion = Number.isInteger(user.tokenVersion)
      ? user.tokenVersion
      : 0;
    const sessionId = randomUUID();
    const now = new Date();
    const idleExpiresAt = new Date(now.getTime() + SESSION_IDLE_TIMEOUT_MS);

    await Session.create({
      user: user._id,
      sessionId,
      tokenVersion,
      lastActivityAt: now,
      idleExpiresAt,
    });

    const token = jwt.sign(
      {
        sub: user._id.toString(),
        tokenVersion,
        sid: sessionId,
      },
      process.env.JWT_SECRET,
      { expiresIn: "8h" },
    );

    return res.json({
      message: "Login successful.",
      token,
      session: {
        id: sessionId,
        idleExpiresAt,
        serverTime: now.toISOString(),
        idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS,
        warningBeforeMs: SESSION_WARNING_BEFORE_MS,
      },
      user: {
        id: user._id,
        name: user.name,
        username: user.username || "",
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        profilePhotoUrl: user.profilePhotoUrl || "",
        preferences: {
          appearance: user.preferences?.appearance || "system",
          defaultWorkspace: user.preferences?.defaultWorkspace || "",
        },
      },
    });
  } catch (error) {
    console.error("Login failed:", error.message);

    return res.status(500).json({
      message: "Unable to log in.",
    });
  }
});

// ========================================
// EXTEND THIS DEVICE'S SESSION AFTER GENUINE USER ACTIVITY
// ========================================

router.post("/session/activity", requireAuth, async (req, res) => {
  try {
    const now = new Date();
    const idleExpiresAt = new Date(now.getTime() + SESSION_IDLE_TIMEOUT_MS);

    const updatedSession = await Session.findOneAndUpdate(
      {
        _id: req.sessionRecord._id,
        revokedAt: null,
        idleExpiresAt: { $gt: now },
      },
      {
        $set: {
          lastActivityAt: now,
          idleExpiresAt,
        },
      },
      { returnDocument: "after" },
    ).select("sessionId idleExpiresAt");

    if (!updatedSession) {
      return res.status(401).json({
        message: "Your session has expired. Please sign in again.",
      });
    }

    return res.json({
      message: "Session activity recorded.",
      session: {
        id: updatedSession.sessionId,
        idleExpiresAt: updatedSession.idleExpiresAt,
        serverTime: now.toISOString(),
      },
    });
  } catch (error) {
    console.error("Recording session activity failed:", error.message);
    return res.status(500).json({
      message: "Unable to extend your session right now.",
    });
  }
});

// ========================================
// LOG OUT AND REVOKE EXISTING TOKENS
// ========================================

router.post("/logout", requireAuth, async (req, res) => {
  try {
    const revokedAt = new Date();
    const currentSession = req.sessionRecord;

    if (
      !currentSession ||
      currentSession.user.toString() !== req.user._id.toString() ||
      !currentSession.revokeAt(revokedAt)
    ) {
      return res.status(401).json({
        message: "This device session has already ended. Please sign in again.",
      });
    }

    // A normal sign-out revokes only this browser/device. Account-wide
    // tokenVersion changes remain reserved for access/security revocations.
    await currentSession.save();

    return res.json({
      message: "Signed out of this device successfully.",
    });
  } catch (error) {
    console.error("Logout failed:", error.message);

    return res.status(500).json({
      message: "Unable to revoke this device session. Please try again.",
    });
  }
});

// ========================================
// GET CURRENT USER
// ========================================

router.get("/me", requireAuth, (req, res) => {
  return res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      username: req.user.username || "",
      email: req.user.email,
      role: req.user.role,
      isActive: req.user.isActive,
      profilePhotoUrl: req.user.profilePhotoUrl || "",
      preferences: {
        appearance: req.user.preferences?.appearance || "system",
        defaultWorkspace: req.user.preferences?.defaultWorkspace || "",
        inbox: inboxPreferences(req.user.preferences?.inbox),
      },
    },
  });
});

module.exports = router;
