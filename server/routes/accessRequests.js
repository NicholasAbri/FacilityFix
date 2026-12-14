const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const ReporterAccessRequest = require("../models/ReporterAccessRequest");
const { createNotifications } = require("../services/notifications");

const { requireAuth, requireRole } = require("../middleware/auth");
const { withFacilityManagementAudit } = require("../services/facilityAudit");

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

  try {
    const request = await ReporterAccessRequest.findById(req.params.id).select("name status");

    if (!request) {
      return res.status(404).json({ message: "Access request not found." });
    }
    if (request.status !== "pending") {
      return res.status(409).json({ message: "This request has already been reviewed." });
    }

    const event = {
      action: "reporter_access_approved",
      targetType: "reporter_access_request",
      targetId: request._id.toString(),
      targetName: request.name,
      changes: [{ field: "requestStatus", before: "pending", after: "approved" }],
    };

    let approvedUser = null;

    await withFacilityManagementAudit(req.user, event, async (session) => {
      const claimed = await ReporterAccessRequest.findOneAndUpdate(
        { _id: request._id, status: "pending" },
        {
          $set: {
            status: "approved",
            reviewedBy: req.user._id,
            reviewedAt: new Date(),
          },
        },
        { returnDocument: "after", session },
      ).select("+passwordHash");

      if (!claimed) {
        const error = new Error("This request has already been reviewed. Refresh the list.");
        error.status = 409;
        throw error;
      }

      const { name, email, passwordHash } = claimed;

      // Keep all operations on this transaction session sequential.
      const existingUser = await User.findOne({ email }).session(session);
      const repairerRecord = await RepairerAuthorization.findOne({
        email,
      }).session(session);
      const reporterRecord = await ReporterAuthorization.findOne({
        email,
      }).session(session);

      if (existingUser || repairerRecord || reporterRecord || !passwordHash) {
        const error = new Error(
          "This email already has an account or an authorization record. Reject this request or manage the email from the Reporters page.",
        );
        error.status = 409;
        throw error;
      }

      const [user] = await User.create(
        [{
          name,
          email,
          passwordHash,
          role: "reporter",
          isActive: true,
        }],
        { session },
      );

      await ReporterAuthorization.create(
        [{
          name,
          email,
          isActive: true,
          authorizedBy: req.user._id,
          registeredUser: user._id,
        }],
        { session },
      );

      await ReporterAccessRequest.updateOne(
        { _id: claimed._id },
        { $unset: { passwordHash: "" } },
        { session },
      );

      approvedUser = user;
    });

    try {
      await createNotifications([approvedUser._id], {
        category: "access",
        title: "Reporter access approved",
        message: "Your request to use FacilityFix as a Reporter has been approved. You can now sign in and submit maintenance tickets.",
        targetPath: "/report/overview",
      });
    } catch (notificationError) {
      console.error("Reporter access approval notification failed:", notificationError.message);
    }

    return res.json({
      message: "Access request approved. The reporter can now log in.",
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "An account or authorization already exists for this email.",
      });
    }

    console.error("Approving access request failed:", error.message);
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to approve this request.",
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
    const request = await ReporterAccessRequest.findById(req.params.id).select("name status");

    if (!request) {
      return res.status(404).json({ message: "Access request not found." });
    }
    if (request.status !== "pending") {
      return res.status(409).json({ message: "This request has already been reviewed." });
    }

    await withFacilityManagementAudit(req.user, {
      action: "reporter_access_rejected",
      targetType: "reporter_access_request",
      targetId: request._id.toString(),
      targetName: request.name,
      changes: [{ field: "requestStatus", before: "pending", after: "rejected" }],
    }, async (session) => {
      const rejected = await ReporterAccessRequest.findOneAndUpdate(
        { _id: request._id, status: "pending" },
        {
          $set: {
            status: "rejected",
            reviewedBy: req.user._id,
            reviewedAt: new Date(),
          },
        },
        { returnDocument: "after", session },
      );

      if (!rejected) {
        const error = new Error("This request has already been reviewed. Refresh the list.");
        error.status = 409;
        throw error;
      }

      return rejected;
    });

    return res.json({ message: "Access request rejected." });
  } catch (error) {
    console.error("Rejecting access request failed:", error.message);
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to reject this request.",
    });
  }
});

module.exports = router;
