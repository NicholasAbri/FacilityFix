const jwt = require("jsonwebtoken");
const User = require("../models/User");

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
