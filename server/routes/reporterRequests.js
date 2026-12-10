const express = require("express");
const mongoose = require("mongoose");

const ReporterAccessRequest = require("../models/ReporterAccessRequest");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const User = require("../models/User");

const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

// Only authenticated managers can access these routes.
router.use(requireAuth, requireRole("manager"));

// ========================================
// MANAGER: VIEW PENDING REPORTER REQUESTS
// ========================================

router.get("/", async (req, res) => {
  try {
    const requests = await ReporterAccessRequest.find({
      status: "pending",
    })
      .select("name email status createdAt")
      .sort({ createdAt: -1 });

    return res.json(requests);
  } catch (error) {
    console.error("Fetching reporter requests failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve reporter access requests.",
    });
  }
});

// ========================================
// MANAGER: APPROVE REPORTER REQUEST
// ========================================

router.patch("/:id/approve", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid access request ID.",
      });
    }

    const accessRequest = await ReporterAccessRequest.findById(
      req.params.id,
    ).select("+passwordHash");

    if (!accessRequest) {
      return res.status(404).json({
        message: "Access request not found.",
      });
    }

    if (accessRequest.status !== "pending") {
      return res.status(409).json({
        message: "This access request has already been reviewed.",
      });
    }

    if (!accessRequest.passwordHash) {
      return res.status(409).json({
        message: "This request does not contain a valid password setup.",
      });
    }

    // Do not convert an account belonging to another role.
    let user = await User.findOne({
      email: accessRequest.email,
    });

    if (user && user.role !== "reporter") {
      return res.status(409).json({
        message: "This email already belongs to an account with another role.",
      });
    }

    // Create the Reporter account after approval.
    if (!user) {
      user = await User.create({
        name: accessRequest.name,
        email: accessRequest.email,
        passwordHash: accessRequest.passwordHash,
        role: "reporter",
        isActive: true,
      });
    } else {
      user.name = accessRequest.name;
      user.isActive = true;
      await user.save();
    }

    // Create or update Reporter authorization.
    let reporterAuthorization = await ReporterAuthorization.findOne({
      email: accessRequest.email,
    });

    if (
      reporterAuthorization?.registeredUser &&
      reporterAuthorization.registeredUser.toString() !== user._id.toString()
    ) {
      return res.status(409).json({
        message:
          "This email is already linked to another Reporter account. Contact the administrator.",
      });
    }

    if (reporterAuthorization) {
      reporterAuthorization.name = accessRequest.name;
      reporterAuthorization.isActive = true;
      reporterAuthorization.authorizedBy = req.user._id;
      reporterAuthorization.registeredUser = user._id;

      await reporterAuthorization.save();
    } else {
      await ReporterAuthorization.create({
        name: accessRequest.name,
        email: accessRequest.email,
        isActive: true,
        authorizedBy: req.user._id,
        registeredUser: user._id,
      });
    }

    // Mark request as approved and remove stored password hash.
    accessRequest.status = "approved";
    accessRequest.reviewedBy = req.user._id;
    accessRequest.reviewedAt = new Date();
    accessRequest.passwordHash = undefined;

    await accessRequest.save();

    return res.status(200).json({
      message: `${accessRequest.name}'s Reporter account has been approved and activated.`,
      user: {
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "An account or authorization already exists for this email.",
      });
    }

    console.error("Approving reporter request failed:", error.message);

    return res.status(500).json({
      message: "Unable to approve reporter access request.",
    });
  }
});

// ========================================
// MANAGER: REJECT REPORTER REQUEST
// ========================================

router.patch("/:id/reject", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid access request ID.",
      });
    }

    const accessRequest = await ReporterAccessRequest.findById(req.params.id);

    if (!accessRequest) {
      return res.status(404).json({
        message: "Access request not found.",
      });
    }

    if (accessRequest.status !== "pending") {
      return res.status(409).json({
        message: "This access request has already been reviewed.",
      });
    }

    accessRequest.status = "rejected";
    accessRequest.reviewedBy = req.user._id;
    accessRequest.reviewedAt = new Date();
    accessRequest.passwordHash = undefined;

    await accessRequest.save();

    return res.status(200).json({
      message: `${accessRequest.name}'s access request has been rejected.`,
    });
  } catch (error) {
    console.error("Rejecting reporter request failed:", error.message);

    return res.status(500).json({
      message: "Unable to reject reporter access request.",
    });
  }
});

module.exports = router;
