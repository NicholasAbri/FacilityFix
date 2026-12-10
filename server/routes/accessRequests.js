const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const ReporterAccessRequest = require("../models/ReporterAccessRequest");
const { createNotifications } = require("../services/notifications");

const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireRole("manager"));

function shape(request) {
  return {
    id: request._id.toString(),
    name: request.name,
    email: request.email,
    status: request.status,
    createdAt: request.createdAt,
    reviewedAt: request.reviewedAt,
  };
}

function checkId(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ message: "Invalid access request ID." });
    return false;
  }
  return true;
}

// ========================================
// LIST ACCESS REQUESTS
// GET /api/manager/access-requests?status=pending|approved|rejected|all
// ========================================

router.get("/", async (req, res) => {
  try {
    const allowed = ["pending", "approved", "rejected", "all"];
    const status = allowed.includes(req.query.status)
      ? req.query.status
      : "pending";

    const filter = status === "all" ? {} : { status };

    const requests = await ReporterAccessRequest.find(filter)
      .select("name email status createdAt reviewedAt")
      .sort({ createdAt: -1 })
      .limit(200);

    return res.json(requests.map(shape));
  } catch (error) {
    console.error("Fetching access requests failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve access requests.",
    });
  }
});

// ========================================
// APPROVE
// PATCH /api/manager/access-requests/:id/approve
// ========================================

router.patch("/:id/approve", async (req, res) => {
  if (!checkId(req, res)) return;

  let claimed = null;

  try {
    // Claim the request first, so two clicks cannot approve it twice.
    claimed = await ReporterAccessRequest.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      {
        status: "approved",
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      },
    ).select("+passwordHash");

    if (!claimed) {
      const exists = await ReporterAccessRequest.exists({
        _id: req.params.id,
      });

      return res.status(exists ? 409 : 404).json({
        message: exists
          ? "This request has already been reviewed."
          : "Access request not found.",
      });
    }

    const { name, email, passwordHash } = claimed;

    const [existingUser, repairerRecord, reporterRecord] = await Promise.all([
      User.findOne({ email }),
      RepairerAuthorization.findOne({ email }),
      ReporterAuthorization.findOne({ email }),
    ]);

    if (existingUser || repairerRecord || reporterRecord || !passwordHash) {
      await ReporterAccessRequest.updateOne(
        { _id: claimed._id },
        { status: "pending", reviewedBy: null, reviewedAt: null },
      );

      return res.status(409).json({
        message:
          "This email already has an account or an authorization record. Reject this request or manage the email from the Reporters page.",
      });
    }

    const user = await User.create({
      name,
      email,
      passwordHash,
      role: "reporter",
      isActive: true,
    });

    try {
      await ReporterAuthorization.create({
        name,
        email,
        isActive: true,
        authorizedBy: req.user._id,
        registeredUser: user._id,
      });
    } catch (error) {
      await User.deleteOne({ _id: user._id });
      throw error;
    }

    // The password hash is no longer needed once the account exists.
    await ReporterAccessRequest.updateOne(
      { _id: claimed._id },
      { $unset: { passwordHash: "" } },
    );

    await createNotifications([user._id], {
      category: "access",
      title: "Reporter access approved",
      message: "Your request to use FacilityFix as a Reporter has been approved. You can now sign in and submit maintenance tickets.",
      targetPath: "/report/overview",
    });

    return res.json({
      message: "Access request approved. The reporter can now log in.",
    });
  } catch (error) {
    // Put the request back so the manager can try again.
    if (claimed) {
      await ReporterAccessRequest.updateOne(
        { _id: claimed._id },
        { status: "pending", reviewedBy: null, reviewedAt: null },
      ).catch(() => {});
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: "An account or authorization already exists for this email.",
      });
    }

    console.error("Approving access request failed:", error.message);

    return res.status(500).json({
      message: "Unable to approve this request.",
    });
  }
});

// ========================================
// REJECT
// PATCH /api/manager/access-requests/:id/reject
// ========================================

router.patch("/:id/reject", async (req, res) => {
  if (!checkId(req, res)) return;

  try {
    const rejected = await ReporterAccessRequest.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      {
        status: "rejected",
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      },
    );

    if (!rejected) {
      const exists = await ReporterAccessRequest.exists({
        _id: req.params.id,
      });

      return res.status(exists ? 409 : 404).json({
        message: exists
          ? "This request has already been reviewed."
          : "Access request not found.",
      });
    }

    return res.json({ message: "Access request rejected." });
  } catch (error) {
    console.error("Rejecting access request failed:", error.message);

    return res.status(500).json({
      message: "Unable to reject this request.",
    });
  }
});

module.exports = router;
