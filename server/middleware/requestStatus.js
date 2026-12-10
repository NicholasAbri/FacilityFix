const bcrypt = require("bcryptjs");

const User = require("../models/User");
const ReporterAccessRequest = require("../models/ReporterAccessRequest");

// Runs before the login route.
// If the person has no account yet but has an access request, and the password
// they typed matches the one they chose in the request, tell them the status.
// Anyone else falls through to the normal login, so nothing else changes.
async function requestStatus(req, res, next) {
  try {
    const body = req.body || {};

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    const password = body.password;

    if (!email || typeof password !== "string") {
      return next();
    }

    const hasAccount = await User.exists({ email });

    if (hasAccount) {
      return next();
    }

    const request = await ReporterAccessRequest.findOne({ email })
      .sort({ createdAt: -1 })
      .select("+passwordHash status");

    if (!request || !request.passwordHash) {
      return next();
    }

    const passwordMatches = await bcrypt.compare(
      password,
      request.passwordHash,
    );

    if (!passwordMatches) {
      return next();
    }

    if (request.status === "pending") {
      return res.status(403).json({
        message:
          "Your access request is still waiting for the manager's decision. Please try again later.",
        requestStatus: "pending",
      });
    }

    if (request.status === "rejected") {
      return res.status(403).json({
        message:
          "Your access request was not approved. Please contact the manager.",
        requestStatus: "rejected",
      });
    }

    return next();
  } catch (error) {
    console.error("Request status check failed:", error.message);
    return next();
  }
}

module.exports = requestStatus;
