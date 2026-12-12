const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Session = require("../models/Session");

const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");

async function requireAuth(req, res, next) {
  const authorization = req.headers.authorization;

  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      message: "Authentication required.",
    });
  }

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({
      message: "Invalid or expired token.",
    });
  }

  try {
    const user = await User.findById(decoded.sub);

    if (!user || !user.isActive) {
      return res.status(401).json({
        message: "Your account is unavailable.",
      });
    }

    // Older accounts without tokenVersion are treated as version zero.
    // The per-device session ID is still required below for authenticated access.
    const tokenVersion = Number.isInteger(user.tokenVersion)
      ? user.tokenVersion
      : 0;
    const presentedTokenVersion = Number.isInteger(decoded.tokenVersion)
      ? decoded.tokenVersion
      : 0;

    if (presentedTokenVersion !== tokenVersion) {
      return res.status(401).json({
        message: "Your session has ended. Please log in again.",
      });
    }

    // New logins carry a device/browser session ID. Legacy tokens without a
    // session record must sign in again before protected access is granted.
    if (typeof decoded.sid !== "string" || !decoded.sid) {
      return res.status(401).json({
        message: "Your session must be refreshed. Please sign in again.",
      });
    }

    const sessionRecord = await Session.findOne({
      user: user._id,
      sessionId: decoded.sid,
      tokenVersion: presentedTokenVersion,
      revokedAt: null,
      idleExpiresAt: { $gt: new Date() },
    });

    if (!sessionRecord) {
      return res.status(401).json({
        message: "Your session has expired or ended. Please sign in again.",
      });
    }

    if (user.role === "reporter") {
      const reporterAuthorization = await ReporterAuthorization.findOne({
        email: user.email,
        registeredUser: user._id,
        isActive: true,
      });

      if (!reporterAuthorization) {
        return res.status(403).json({
          message: "Your reporter access has been revoked or is inactive.",
        });
      }
    }

    if (user.role === "repairer") {
      const repairerAuthorization = await RepairerAuthorization.findOne({
        email: user.email,
        registeredUser: user._id,
        isActive: true,
      });

      if (!repairerAuthorization) {
        return res.status(403).json({
          message: "Your repairer access has been revoked or is inactive.",
        });
      }
    }

    req.user = user;
    req.sessionRecord = sessionRecord;
    next();
  } catch (error) {
    console.error("Authentication error:", error.message);

    return res.status(500).json({
      message: "Unable to verify account access.",
    });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: "You do not have permission to perform this action.",
      });
    }

    next();
  };
}

module.exports = { requireAuth, requireRole };
