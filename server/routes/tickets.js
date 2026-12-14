const express = require("express");
const mongoose = require("mongoose");

const Ticket = require("../models/Ticket");
const { persistTicketMutation } = require("../services/ticketEvents");
const Notification = require("../models/Notification");
const Counter = require("../models/Counter");
const User = require("../models/User");
const Facility = require("../models/Facility");
const { SINGLE_FACILITY_KEY, normalizeName } = require("../constants/facility");
const {
  canViewTicketParticipantProfile,
  serializeTicketParticipantProfile,
} = require("../utils/ticketProfileAccess");

const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const { createNotifications, notifyManagers } = require("../services/notifications");
const {
  normalizeDecisionReason,
  canReporterCancel,
  canManagerReject,
  canManagerCancelAssignment,
  canManagerStopWork,
} = require("../utils/ticketDecision");
const {
  sendTicketSubmittedEmail,
  sendTicketAssignedEmail,
  sendTicketResolvedEmail,
  deliverTicketEmailSafely,
} = require("../services/ticketEmails");

const { requireAuth, requireRole } = require("../middleware/auth");
const { serializeReporterBoardTicket } = require("../utils/reporterBoard");
const TicketEvent = require("../models/TicketEvent");
const { serializeReporterTicketProgress } = require("../utils/reporterTicketProgress");
const uploadTicketPhoto = require("../middleware/upload");

const { cloudinary, cloudinaryConfigured } = require("../config/cloudinary");

const router = express.Router();

const validUrgencies = ["Not urgent", "Needs attention soon", "Urgent"];
const validPriorities = ["Low", "Medium", "High"];

const validStatuses = [
  "Submitted",
  "In Progress",
  "Work Completed",
  "Resolved",
  "Rejected",
  "Cancelled",
];

const nextStatus = {
  Submitted: "In Progress",
  "In Progress": "Work Completed",
  "Work Completed": "Resolved",
  Resolved: null,
};

function removeTicketEmailMetadata(ticket) {
  const safeTicket = ticket.toObject();

  delete safeTicket.submissionEmailSentAt;
  delete safeTicket.assignmentEmailSentAt;
  delete safeTicket.resolvedAt;
  delete safeTicket.resolutionEmailSentAt;
  delete safeTicket.closedBy;

  return safeTicket;
}

// Remove private assignment information from reporter responses.
function removePrivateNotes(ticket) {
  const safeTicket = removeTicketEmailMetadata(ticket);

  delete safeTicket.assignmentNotes;
  delete safeTicket.assignmentNotificationPending;
  delete safeTicket.assignmentNotificationAt;
  delete safeTicket.assignmentNotificationAcknowledgedAt;

  return safeTicket;
}

async function markTicketEmailSent(ticket, fieldName) {
  try {
    ticket[fieldName] = new Date();
    await ticket.save();
  } catch (error) {
    console.error(
      "[FacilityFix email] Could not record " + fieldName + " for " + ticket.ticketNumber + ".",
      error.code || error.message,
    );
  }
}

// ========================================
// HELPER: UPLOAD PHOTO BUFFER TO CLOUDINARY
// ========================================

function uploadPhotoBuffer(buffer, folder = "facilityfix/tickets") {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        // Keep browser-friendly uploads unchanged. Cloudinary converts other
        // supported input formats (including HEIC/HEIF camera photos) to JPEG.
        format: "jpg",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
      },
      (error, result) => {
        if (error) return reject(error);

        if (!result || !result.secure_url || !result.public_id) {
          return reject(new Error("Cloudinary did not return a complete image reference."));
        }

        resolve(result);
      },
    );

    uploadStream.end(buffer);
  });
}


async function resolveTicketLocation(body) {
  // Accept the legacy string payload during client rollout. Existing historical
  // tickets remain readable and older open clients do not lose compatibility.
  if (!body?.locationType && typeof body?.location === "string" && body.location.trim()) {
    const legacyLocation = body.location.trim();

    return {
      ok: true,
      values: {
        location: legacyLocation,
        locationType: "legacy",
        facilityId: null,
        floorId: null,
        spaceTypeId: null,
        spaceId: null,
        locationSnapshot: { displayText: legacyLocation, description: legacyLocation },
        locationReviewStatus: "not_required",
        locationReviewedAt: null,
        locationReviewedBy: null,
        locationReviewAction: null,
        locationCatalogueSpaceId: null,
      },
    };
  }

  const facility = await Facility.findOne({ singletonKey: SINGLE_FACILITY_KEY });

  if (!facility || facility.setupStatus !== "complete") {
    return {
      ok: false,
      status: 409,
      message: "Facility setup must be completed before maintenance locations can be selected.",
    };
  }

  if (body.locationType === "registered") {
    const { floorId, spaceTypeId, spaceId } = body;

    if (
      !mongoose.Types.ObjectId.isValid(floorId || "") ||
      !mongoose.Types.ObjectId.isValid(spaceTypeId || "") ||
      !mongoose.Types.ObjectId.isValid(spaceId || "")
    ) {
      return {
        ok: false,
        status: 400,
        message: "Select a floor, space type and specific space.",
      };
    }

    const floor = facility.floors.id(floorId);
    const spaceType = facility.spaceTypes.id(spaceTypeId);
    const space = facility.spaces.id(spaceId);

    if (!floor || floor.status !== "active") {
      return { ok: false, status: 400, message: "The selected floor is no longer available. Refresh and try again." };
    }

    if (!spaceType || spaceType.status !== "active") {
      return { ok: false, status: 400, message: "The selected space type is no longer available. Refresh and try again." };
    }

    if (
      !space ||
      space.status !== "active" ||
      space.floorId.toString() !== floor._id.toString() ||
      space.spaceTypeId.toString() !== spaceType._id.toString()
    ) {
      return { ok: false, status: 400, message: "The selected space does not belong to that floor and space type. Refresh and select it again." };
    }

    const displayText = [floor.name, spaceType.name, space.name].join(" · ");

    return {
      ok: true,
      values: {
        location: displayText,
        locationType: "registered",
        facilityId: facility._id,
        floorId: floor._id,
        spaceTypeId: spaceType._id,
        spaceId: space._id,
        locationSnapshot: {
          facilityName: facility.name,
          floorName: floor.name,
          spaceTypeName: spaceType.name,
          spaceName: space.name,
          displayText,
        },
        locationReviewStatus: "not_required",
        locationReviewedAt: null,
        locationReviewedBy: null,
        locationReviewAction: null,
        locationCatalogueSpaceId: null,
      },
    };
  }

  if (body.locationType === "unlisted") {
    const description = typeof body.unlistedLocationDescription === "string"
      ? body.unlistedLocationDescription.trim().replace(/\s+/g, " ")
      : "";

    if (!description) {
      return { ok: false, status: 400, message: "Describe the location that is not listed." };
    }

    if (description.length > 500) {
      return { ok: false, status: 400, message: "The unlisted location description cannot exceed 500 characters." };
    }

    const displayText = "Location not listed: " + description;

    return {
      ok: true,
      values: {
        location: displayText,
        locationType: "unlisted",
        facilityId: facility._id,
        floorId: null,
        spaceTypeId: null,
        spaceId: null,
        locationSnapshot: {
          facilityName: facility.name,
          description,
          displayText,
        },
        locationReviewStatus: "pending",
        locationReviewedAt: null,
        locationReviewedBy: null,
        locationReviewAction: null,
        locationCatalogueSpaceId: null,
      },
    };
  }

  return {
    ok: false,
    status: 400,
    message: "Choose a registered location or select Location not listed.",
  };
}

// ========================================
// REPORTER: UPLOAD A PHOTO WHEN IT IS SELECTED
// ========================================

router.post(
  "/photo",
  requireAuth,
  requireRole("reporter"),
  uploadTicketPhoto,
  async (req, res) => {
    try {
      const authorization = await ReporterAuthorization.findOne({
        email: req.user.email,
        registeredUser: req.user._id,
        isActive: true,
      });

      if (!authorization) {
        return res.status(403).json({
          message: "Your reporting access has been revoked. You cannot upload ticket photos.",
        });
      }

      if (!req.file) {
        return res.status(400).json({ message: "Choose a photo to upload." });
      }

      if (!cloudinaryConfigured) {
        return res.status(503).json({
          message: "Photo uploads are not configured. Please contact the facility manager.",
        });
      }

      const folder = `facilityfix/ticket-drafts/${req.user._id}`;
      const uploadedPhoto = await uploadPhotoBuffer(req.file.buffer, folder);

      return res.status(201).json({
        photoUrl: uploadedPhoto.secure_url,
        photoPublicId: uploadedPhoto.public_id,
      });
    } catch (error) {
      console.error("Reporter photo upload failed:", error.message);
      return res.status(502).json({
        message: "The photo could not be uploaded. Please try again.",
      });
    }
  },
);

// Remove a photo that was uploaded to a draft but has not been attached to a ticket.
router.delete(
  "/photo",
  requireAuth,
  requireRole("reporter"),
  async (req, res) => {
    try {
      const photoPublicId = typeof req.body?.photoPublicId === "string"
        ? req.body.photoPublicId
        : "";
      const ownedFolder = `facilityfix/ticket-drafts/${req.user._id}/`;

      if (!photoPublicId.startsWith(ownedFolder)) {
        return res.status(403).json({ message: "You cannot remove this photo." });
      }

      if (!cloudinaryConfigured) {
        return res.status(503).json({ message: "Photo storage is unavailable." });
      }

      const result = await cloudinary.uploader.destroy(photoPublicId, {
        resource_type: "image",
        invalidate: true,
      });

      if (!["ok", "not found"].includes(result?.result)) {
        return res.status(502).json({ message: "The photo could not be removed." });
      }

      return res.status(200).json({ message: "Draft photo removed." });
    } catch (error) {
      console.error("Reporter draft photo removal failed:", error.message);
      return res.status(500).json({ message: "Unable to remove the draft photo." });
    }
  },
);

// ========================================
// REPORTER: CREATE TICKET
// ========================================

router.post(
  "/",
  requireAuth,
  requireRole("reporter"),
  uploadTicketPhoto,
  async (req, res) => {
    let uploadedPhotoPublicId = null;

    try {
      const { description, urgency } = req.body;

      const authorization = await ReporterAuthorization.findOne({
        email: req.user.email,
        registeredUser: req.user._id,
        isActive: true,
      });

      if (!authorization) {
        return res.status(403).json({
          message:
            "Your reporting access has been revoked. You cannot submit new tickets.",
        });
      }

      const locationResult = await resolveTicketLocation(req.body);

      if (!locationResult.ok) {
        return res.status(locationResult.status).json({ message: locationResult.message });
      }

      if (
        typeof description !== "string" ||
        !description.trim()
      ) {
        return res.status(400).json({
          message: "Issue description is required.",
        });
      }

      if (!validUrgencies.includes(urgency)) {
        return res.status(400).json({
          message: "Please select a valid urgency.",
        });
      }

      let photoUrl = "";

      if (req.file) {
        // Backward compatibility for clients that still upload the photo with
        // the ticket submission request.
        if (!cloudinaryConfigured) {
          return res.status(503).json({
            message:
              "Photo uploads are not configured. Please contact the facility manager or submit the ticket without a photo.",
          });
        }

        try {
          const uploadedPhoto = await uploadPhotoBuffer(req.file.buffer);

          photoUrl = uploadedPhoto.secure_url;
          uploadedPhotoPublicId = uploadedPhoto.public_id;
        } catch (uploadError) {
          console.error("Cloudinary photo upload failed:", uploadError.message);

          return res.status(502).json({
            message: "The photo could not be uploaded. Please try again.",
          });
        }
      } else if (req.body.photoPublicId) {
        const expectedFolder = `facilityfix/ticket-drafts/${req.user._id}/`;
        const photoPublicId = String(req.body.photoPublicId);

        if (!photoPublicId.startsWith(expectedFolder)) {
          return res.status(403).json({
            message: "This photo does not belong to your account.",
          });
        }

        if (!cloudinaryConfigured) {
          return res.status(503).json({ message: "Photo storage is unavailable." });
        }

        try {
          const uploadedPhoto = await cloudinary.api.resource(photoPublicId, {
            resource_type: "image",
          });

          if (
            !uploadedPhoto?.secure_url ||
            (req.body.photoUrl && req.body.photoUrl !== uploadedPhoto.secure_url)
          ) {
            return res.status(400).json({
              message: "The uploaded photo could not be verified. Please upload it again.",
            });
          }

          photoUrl = uploadedPhoto.secure_url;
          uploadedPhotoPublicId = photoPublicId;
        } catch (photoError) {
          console.error("Draft photo verification failed:", photoError.message);
          return res.status(400).json({
            message: "The uploaded photo could not be verified. Please upload it again.",
          });
        }
      }

      const counter = await Counter.findOneAndUpdate(
        { _id: "ticketSequence" },
        { $inc: { seq: 1 } },
        {
          returnDocument: "after",
          upsert: true,
          setDefaultsOnInsert: true,
        },
      );

      const year = String(new Date().getFullYear()).slice(-2);

      const ticketNumber = `#FFX-${year}-${String(counter.seq).padStart(6, "0")}`;

      const ticket = new Ticket({
        ticketNumber,
        ...locationResult.values,
        description: description.trim(),
        urgency,
        photoUrl,
        reporter: req.user._id,
      });

      await persistTicketMutation({
        ticket,
        actor: req.user,
        events: [{
          eventType: "ticket_created",
          newValue: {
            status: ticket.status,
            urgency: ticket.urgency,
            priority: ticket.priority,
            location: ticket.locationSnapshot?.displayText || ticket.location,
          },
        }],
      });

      const submissionEmailSent = await deliverTicketEmailSafely(
        "ticket-submitted",
        ticket.ticketNumber,
        () =>
          sendTicketSubmittedEmail({
            to: req.user.email,
            reporterName: req.user.name,
            ticket,
            idempotencyKey: "ticket-submitted:" + ticket._id.toString(),
          }),
      );

      if (submissionEmailSent) {
        await markTicketEmailSent(ticket, "submissionEmailSentAt");
      }

      await Promise.all([
        createNotifications([req.user._id], {
          category: "ticket",
          title: `Ticket submitted: ${ticket.ticketNumber}`,
          message: "Your maintenance ticket has been submitted successfully. You can follow its progress from My Tickets.",
          targetPath: "/report/tickets",
          relatedTicket: ticket._id,
        }),
        notifyManagers({
          category: "ticket",
          title: ticket.locationReviewStatus === "pending"
            ? `Location review needed: ${ticket.ticketNumber}`
            : `New maintenance ticket: ${ticket.ticketNumber}`,
          message: ticket.locationReviewStatus === "pending"
            ? `A Reporter submitted an unlisted location: ${ticket.location}. Review the location in All Tickets. The ticket can proceed through its normal workflow.`
            : `A new maintenance ticket was submitted for ${ticket.location}. Review it in All Tickets.`,
          targetPath: "/manager/tickets",
          relatedTicket: ticket._id,
        }),
      ]);

      return res.status(201).json({
        message: "Ticket submitted successfully.",
        ticket: removePrivateNotes(ticket),
      });
    } catch (error) {
      console.error("Ticket creation failed:", error.message);

      if (uploadedPhotoPublicId) {
        try {
          await cloudinary.uploader.destroy(uploadedPhotoPublicId);
        } catch (cleanupError) {
          console.error("Cloudinary cleanup failed:", cleanupError.message);
        }
      }

      return res.status(500).json({
        message: "Unable to create ticket.",
      });
    }
  },
);

// ========================================
// REPORTER: EDIT OWN SUBMITTED TICKET
// ========================================

router.patch("/:id", requireAuth, requireRole("reporter"), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid ticket ID.",
      });
    }

    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({
        message: "Ticket not found.",
      });
    }

    if (
      !ticket.reporter ||
      ticket.reporter.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        message: "You cannot edit another reporter's ticket.",
      });
    }

    // Once a ticket has ever been assigned, Reporter editing rights do not return.
    if (ticket.assignedRepairer || ticket.hasBeenAssigned) {
      return res.status(409).json({
        message:
          "This ticket can no longer be edited because it has been assigned to a repairer.",
      });
    }

    if (ticket.status !== "Submitted") {
      return res.status(409).json({
        message:
          "This ticket can no longer be edited because work has started or its status has changed.",
      });
    }

    const authorization = await ReporterAuthorization.findOne({
      email: req.user.email,
      registeredUser: req.user._id,
      isActive: true,
    });

    if (!authorization) {
      return res.status(403).json({
        message:
          "Your reporting access has been revoked. You cannot edit tickets.",
      });
    }

    const { description, urgency } = req.body;
    const locationResult = await resolveTicketLocation(req.body);

    if (!locationResult.ok) {
      return res.status(locationResult.status).json({ message: locationResult.message });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        message: "Issue description is required.",
      });
    }

    if (!validUrgencies.includes(urgency)) {
      return res.status(400).json({
        message: "Please select a valid urgency.",
      });
    }

    const previousValues = {
      location: ticket.location,
      locationType: ticket.locationType,
      locationSnapshot: ticket.locationSnapshot?.toObject
        ? ticket.locationSnapshot.toObject()
        : ticket.locationSnapshot,
      description: ticket.description,
      urgency: ticket.urgency,
    };
    const nextValues = {
      location: locationResult.values.location,
      locationType: locationResult.values.locationType,
      locationSnapshot: locationResult.values.locationSnapshot,
      description: description.trim(),
      urgency,
    };

    Object.assign(ticket, locationResult.values);
    ticket.description = nextValues.description;
    ticket.urgency = urgency;

    if (JSON.stringify(previousValues) !== JSON.stringify(nextValues)) {
      await persistTicketMutation({
        ticket,
        actor: req.user,
        events: [{
          eventType: "ticket_edited",
          previousValue: previousValues,
          newValue: nextValues,
        }],
      });
    }

    return res.status(200).json({
      message: "Ticket updated successfully.",
      ticket: removePrivateNotes(ticket),
    });
  } catch (error) {
    console.error("Ticket update failed:", error.message);

    return res.status(500).json({
      message: "Unable to update ticket.",
    });
  }
});


 // ========================================
 // MANAGER: REVIEW AN UNLISTED TICKET LOCATION
 // ========================================

router.patch(
  "/:id/location-review",
  requireAuth,
  requireRole("manager"),
  async (req, res) => {
    let facility = null;
    let addedSpaceId = null;

    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: "Invalid ticket ID." });
      }

      const ticket = await Ticket.findById(req.params.id);

      if (!ticket) {
        return res.status(404).json({ message: "Ticket not found." });
      }

      if (
        ticket.locationType !== "unlisted" ||
        ticket.locationReviewStatus !== "pending"
      ) {
        return res.status(409).json({
          message: "This ticket does not have a pending unlisted-location review.",
        });
      }

      const { action } = req.body || {};

      if (action === "mark_reviewed") {
        ticket.locationReviewAction = "marked_reviewed";
        ticket.locationCatalogueSpaceId = null;
      } else if (action === "add_to_catalogue") {
        const { floorId, spaceTypeId } = req.body || {};
        const spaceName = typeof req.body?.spaceName === "string"
          ? req.body.spaceName.trim().replace(/\s+/g, " ")
          : "";

        if (
          !mongoose.Types.ObjectId.isValid(floorId || "") ||
          !mongoose.Types.ObjectId.isValid(spaceTypeId || "")
        ) {
          return res.status(400).json({
            message: "Select an active floor and space type.",
          });
        }

        if (!spaceName || spaceName.length > 120) {
          return res.status(400).json({
            message: "Enter a space name between 1 and 120 characters.",
          });
        }

        facility = await Facility.findOne({
          _id: ticket.facilityId,
          singletonKey: SINGLE_FACILITY_KEY,
        });

        if (!facility || facility.setupStatus !== "complete") {
          return res.status(409).json({
            message: "The facility catalogue is unavailable. Refresh and try again.",
          });
        }

        const floor = facility.floors.id(floorId);
        const spaceType = facility.spaceTypes.id(spaceTypeId);

        if (!floor || floor.status !== "active") {
          return res.status(400).json({
            message: "The selected floor is no longer active. Refresh and try again.",
          });
        }

        if (!spaceType || spaceType.status !== "active") {
          return res.status(400).json({
            message: "The selected space type is no longer active. Refresh and try again.",
          });
        }

        const normalizedSpaceName = normalizeName(spaceName);
        const duplicate = facility.spaces.some((space) => (
          space.status === "active" &&
          space.floorId.toString() === floor._id.toString() &&
          normalizeName(space.name) === normalizedSpaceName
        ));

        if (duplicate) {
          return res.status(409).json({
            message: "An active space with that name already exists on the selected floor.",
          });
        }

        facility.spaces.push({
          floorId: floor._id,
          spaceTypeId: spaceType._id,
          name: spaceName,
          status: "active",
          createdBy: req.user._id,
          updatedBy: req.user._id,
        });

        const addedSpace = facility.spaces[facility.spaces.length - 1];
        addedSpaceId = addedSpace._id;
        ticket.locationCatalogueSpaceId = addedSpace._id;
        ticket.locationReviewAction = "added_to_catalogue";
      } else {
        return res.status(400).json({
          message: "Choose whether to add the location to the catalogue or mark it reviewed.",
        });
      }

      ticket.locationReviewStatus = "completed";
      ticket.locationReviewedAt = new Date();
      ticket.locationReviewedBy = req.user._id;

      await persistTicketMutation({
        ticket,
        actor: req.user,
        events: [{
          eventType: "location_reviewed",
          previousValue: { reviewStatus: "pending" },
          newValue: {
            reviewStatus: "completed",
            action: ticket.locationReviewAction,
            locationSnapshot: ticket.locationSnapshot?.toObject
              ? ticket.locationSnapshot.toObject()
              : ticket.locationSnapshot,
            catalogueSpaceId: ticket.locationCatalogueSpaceId || null,
          },
        }],
        beforeSave: facility && addedSpaceId
          ? (session) => facility.save({ session })
          : undefined,
      });

      if (ticket.reporter) {
        await createNotifications([ticket.reporter], {
          category: "ticket",
          title: `Location reviewed: ${ticket.ticketNumber}`,
          message: action === "add_to_catalogue"
            ? "The Facility Manager reviewed your unlisted location and added it to the facility catalogue."
            : "The Facility Manager reviewed your unlisted location. No catalogue change was needed.",
          targetPath: "/report/tickets",
          relatedTicket: ticket._id,
        });
      }

      return res.json({
        message: action === "add_to_catalogue"
          ? "The location was added to the facility catalogue and marked as reviewed."
          : "The location was marked as reviewed. The ticket workflow is unchanged.",
        ticket: removePrivateNotes(ticket),
      });
    } catch (error) {
      console.error("Unlisted ticket location review failed:", error.message);
      return res.status(500).json({
        message: "Unable to complete the location review.",
      });
    }
  },
);


// ========================================
// REPORTER / MANAGER: TICKET DECISIONS
// ========================================

router.patch("/:id/cancel", requireAuth, requireRole("reporter"), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const decision = normalizeDecisionReason(req.body?.reason);
    if (!decision.ok) {
      return res.status(400).json({ message: decision.message });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    if (!ticket.reporter || ticket.reporter.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You cannot cancel another Reporter's ticket." });
    }

    if (!canReporterCancel(ticket)) {
      return res.status(409).json({
        message: "A ticket can only be cancelled by its Reporter before it has ever been assigned and while its status is Submitted.",
      });
    }

    const previousStatus = ticket.status;
    ticket.status = "Cancelled";
    ticket.closureType = "cancelled";
    ticket.closureReason = decision.reason;
    ticket.closedAt = new Date();
    ticket.closedBy = req.user._id;

    await persistTicketMutation({
      ticket,
      actor: req.user,
      events: [{
        eventType: "ticket_cancelled",
        previousValue: { status: previousStatus },
        newValue: { status: ticket.status, reason: decision.reason, cancelledBy: "reporter" },
      }],
    });

    await notifyManagers({
      category: "ticket_decision",
      title: `Reporter cancelled ticket: ${ticket.ticketNumber}`,
      message: `${req.user.name} cancelled this ticket. Reason: ${decision.reason}`,
      targetPath: "/manager/tickets",
      relatedTicket: ticket._id,
    });

    return res.json({
      message: "Your ticket has been cancelled and saved in your records.",
      ticket: removePrivateNotes(ticket),
    });
  } catch (error) {
    console.error("Reporter ticket cancellation failed:", error.message);
    return res.status(500).json({ message: "Unable to cancel this ticket." });
  }
});

router.patch("/:id/reject", requireAuth, requireRole("manager"), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const decision = normalizeDecisionReason(req.body?.reason);
    if (!decision.ok) {
      return res.status(400).json({ message: decision.message });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    if (!canManagerReject(ticket)) {
      return res.status(409).json({
        message: "Only a Submitted ticket that has never been assigned can be rejected.",
      });
    }

    const previousStatus = ticket.status;
    ticket.status = "Rejected";
    ticket.closureType = "rejected";
    ticket.closureReason = decision.reason;
    ticket.closedAt = new Date();
    ticket.closedBy = req.user._id;

    await persistTicketMutation({
      ticket,
      actor: req.user,
      events: [{
        eventType: "ticket_rejected",
        previousValue: { status: previousStatus },
        newValue: { status: ticket.status, reason: decision.reason },
      }],
    });

    if (ticket.reporter) {
      await createNotifications([ticket.reporter], {
        category: "ticket_decision",
        title: `Ticket rejected: ${ticket.ticketNumber}`,
        message: `The Facility Manager rejected your maintenance ticket. Reason: ${decision.reason}`,
        targetPath: "/report/tickets",
        relatedTicket: ticket._id,
      });
    }

    return res.json({
      message: "Ticket rejected. The reason has been recorded in its history.",
      ticket: removeTicketEmailMetadata(ticket),
    });
  } catch (error) {
    console.error("Manager ticket rejection failed:", error.message);
    return res.status(500).json({ message: "Unable to reject this ticket." });
  }
});

// Cancelling an assignment does not cancel the ticket. It returns the ticket
// to the unassigned Submitted queue, but never restores Reporter edit/cancel rights.
router.patch("/:id/cancel-assignment", requireAuth, requireRole("manager"), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const decision = normalizeDecisionReason(req.body?.reason);
    if (!decision.ok) {
      return res.status(400).json({ message: decision.message });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    if (!canManagerCancelAssignment(ticket)) {
      return res.status(409).json({
        message: "An assignment can only be cancelled while the ticket is Submitted and before work has started.",
      });
    }

    const previousRepairerId = ticket.assignedRepairer;
    const previousRepairer = await User.findById(previousRepairerId).select("name");
    const previousAssignment = {
      repairerId: previousRepairerId,
      repairerName: previousRepairer?.name || "Former Repairer",
    };

    ticket.assignedRepairer = null;
    ticket.hasBeenAssigned = true;
    ticket.assignmentNotes = "";
    ticket.assignmentNotificationPending = false;
    ticket.assignmentNotificationAcknowledgedAt = null;
    ticket.assignmentNotificationAt = null;
    ticket.assignmentEmailSentAt = null;

    await persistTicketMutation({
      ticket,
      actor: req.user,
      events: [{
        eventType: "assignment_cancelled",
        previousValue: previousAssignment,
        newValue: { assignedRepairer: null, reason: decision.reason },
      }],
    });

    try {
      await Notification.updateMany(
        {
          recipient: previousRepairerId,
          relatedTicket: ticket._id,
          category: { $in: ["message", "assignment"] },
        },
        { $set: { readAt: new Date(), targetPath: "" } },
      );
    } catch (notificationError) {
      console.error("Clearing former assignee message alerts failed:", notificationError.message);
    }

    const notices = [];
    if (ticket.reporter) {
      notices.push(createNotifications([ticket.reporter], {
        category: "assignment",
        title: `Repairer assignment cancelled: ${ticket.ticketNumber}`,
        message: `The Manager cancelled the repairer assignment. The ticket remains submitted and may be reassigned. Reason: ${decision.reason}`,
        targetPath: "/report/tickets",
        relatedTicket: ticket._id,
      }));
    }
    notices.push(createNotifications([previousRepairerId], {
      category: "ticket_decision",
      title: `Assignment cancelled: ${ticket.ticketNumber}`,
      message: `The Manager cancelled this job assignment. Reason: ${decision.reason}`,
      targetPath: "/repairer/overview",
      relatedTicket: ticket._id,
    }));
    await Promise.all(notices);

    return res.json({
      message: "The assignment has been cancelled. The ticket is back in the unassigned queue.",
      ticket: removeTicketEmailMetadata(ticket),
    });
  } catch (error) {
    console.error("Manager assignment cancellation failed:", error.message);
    return res.status(500).json({ message: "Unable to cancel this assignment." });
  }
});

// Exceptional Manager action: stop a job already In Progress and close the ticket.
router.patch("/:id/stop-work", requireAuth, requireRole("manager"), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID." });
    }

    const decision = normalizeDecisionReason(req.body?.reason);
    if (!decision.ok) {
      return res.status(400).json({ message: decision.message });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ message: "Ticket not found." });
    }

    if (!canManagerStopWork(ticket)) {
      return res.status(409).json({
        message: "Manager can stop work only on an assigned ticket that is currently In Progress.",
      });
    }

    const repairerId = ticket.assignedRepairer;
    const previousStatus = ticket.status;
    ticket.status = "Cancelled";
    ticket.closureType = "cancelled";
    ticket.closureReason = decision.reason;
    ticket.closedAt = new Date();
    ticket.closedBy = req.user._id;

    await persistTicketMutation({
      ticket,
      actor: req.user,
      events: [{
        eventType: "work_stopped",
        previousValue: { status: previousStatus, repairerId },
        newValue: { status: ticket.status, reason: decision.reason },
      }],
    });

    const stopWorkNotifications = [];

    if (ticket.reporter) {
      stopWorkNotifications.push(createNotifications([ticket.reporter], {
        category: "ticket_status",
        title: `Work stopped: ${ticket.ticketNumber}`,
        message: `The Facility Manager has stopped work and cancelled this ticket. Reason: ${decision.reason}`,
        targetPath: "/report/tickets",
        relatedTicket: ticket._id,
      }));
    }

    stopWorkNotifications.push(createNotifications([repairerId], {
      category: "ticket_decision",
      title: `Work stopped: ${ticket.ticketNumber}`,
      message: `The Facility Manager has stopped work on this assigned job. Reason: ${decision.reason}`,
      targetPath: "/repairer/history",
      relatedTicket: ticket._id,
    }));

    await Promise.all(stopWorkNotifications);

    return res.json({
      message: "Work has been stopped and the ticket marked Cancelled.",
      ticket: removeTicketEmailMetadata(ticket),
    });
  } catch (error) {
    console.error("Manager stop-work action failed:", error.message);
    return res.status(500).json({ message: "Unable to stop work on this ticket." });
  }
});

// ========================================
// MANAGER: ASSIGN OR REASSIGN TICKET
// ========================================

router.patch(
  "/:id/assign",
  requireAuth,
  requireRole("manager"),
  async (req, res) => {
    try {
      const body = req.body || {};
      const { repairerId } = body;
      const assignmentNotes = body.assignmentNotes;

      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid ticket ID.",
        });
      }

      if (
        typeof repairerId !== "string" ||
        !mongoose.Types.ObjectId.isValid(repairerId)
      ) {
        return res.status(400).json({
          message: "A valid repairer ID is required.",
        });
      }

      if (
        assignmentNotes !== undefined &&
        typeof assignmentNotes !== "string"
      ) {
        return res.status(400).json({
          message: "Assignment notes must be text.",
        });
      }

      if (assignmentNotes && assignmentNotes.length > 500) {
        return res.status(400).json({
          message: "Assignment notes cannot exceed 500 characters.",
        });
      }

      const ticket = await Ticket.findById(req.params.id);

      if (!ticket) {
        return res.status(404).json({
          message: "Ticket not found.",
        });
      }

      if (ticket.status !== "Submitted") {
        return res.status(409).json({
          message:
            "Only tickets with Submitted status can be assigned or reassigned.",
        });
      }

      const authorization = await RepairerAuthorization.findOne({
        registeredUser: repairerId,
        isActive: true,
      });

      if (!authorization) {
        return res.status(400).json({
          message:
            "This repairer is not authorized or their access has been revoked.",
        });
      }

      const repairer = await User.findOne({
        _id: repairerId,
        email: authorization.email,
        role: "repairer",
        isActive: true,
      });

      if (!repairer) {
        return res.status(400).json({
          message: "This repairer does not have an active registered account.",
        });
      }

      const previousRepairer = ticket.assignedRepairer;
      const previousRepairerUser = previousRepairer
        ? await User.findById(previousRepairer).select("name")
        : null;
      const wasReassigned =
        previousRepairer &&
        previousRepairer.toString() !== repairer._id.toString();
      const nextAssignmentNotes = (assignmentNotes || "").trim();
      const assignmentNotesChanged =
        (ticket.assignmentNotes || "") !== nextAssignmentNotes;
      const isNewAssignmentEvent = !previousRepairer || wasReassigned;
      const isNewAssignmentEmailEvent = isNewAssignmentEvent || assignmentNotesChanged;

      ticket.assignedRepairer = repairer._id;
      ticket.hasBeenAssigned = true;
      ticket.assignmentNotes = nextAssignmentNotes;

      // Keep the event identity stable when the same assignment request is retried.
      if (isNewAssignmentEmailEvent) {
        ticket.assignmentNotificationPending = true;
        ticket.assignmentNotificationAt = new Date();
        ticket.assignmentNotificationAcknowledgedAt = null;
        ticket.assignmentEmailSentAt = null;
      }

      await persistTicketMutation({
        ticket,
        actor: req.user,
        events: isNewAssignmentEvent
          ? [{
              eventType: "assignment_changed",
              previousValue: previousRepairer
                ? {
                    repairerId: previousRepairer,
                    repairerName: previousRepairerUser?.name || "Former Repairer",
                  }
                : null,
              newValue: {
                repairerId: repairer._id,
                repairerName: repairer.name,
              },
            }]
          : [],
      });

      if (wasReassigned && previousRepairer) {
        try {
          // A former assignee keeps no active access to either ticket thread.
          // Preserve the messages, but clear stale message alerts that now lead
          // to a conversation the former assignee can no longer open.
          await Notification.updateMany(
            {
              recipient: previousRepairer,
              relatedTicket: ticket._id,
              category: "message",
            },
            {
              $set: {
                readAt: new Date(),
                targetPath: "",
              },
            },
          );
        } catch (notificationError) {
          console.error(
            "Clearing former assignee message alerts failed:",
            notificationError.message,
          );
        }
      }

      await ticket.populate("assignedRepairer", "name email");

      // Retry an unsent email with the same event key, without sending duplicates.
      if (!ticket.assignmentEmailSentAt && ticket.assignmentNotificationAt) {
        const assignmentEventTime = new Date(ticket.assignmentNotificationAt).getTime();
        const assignmentEmailSent = await deliverTicketEmailSafely(
          "ticket-assigned",
          ticket.ticketNumber,
          () =>
            sendTicketAssignedEmail({
              to: repairer.email,
              repairerName: repairer.name,
              ticket,
              assignmentNotes: ticket.assignmentNotes,
              idempotencyKey:
                "ticket-assigned:" +
                ticket._id.toString() +
                ":" +
                assignmentEventTime,
            }),
        );

        if (assignmentEmailSent) {
          await markTicketEmailSent(ticket, "assignmentEmailSentAt");
        }
      }

      if (isNewAssignmentEvent || assignmentNotesChanged) {
        const assignmentNotifications = [
          createNotifications([repairer._id], {
            category: "assignment",
            title: assignmentNotesChanged && !isNewAssignmentEvent
              ? `Assignment instructions updated: ${ticket.ticketNumber}`
              : `New job assigned: ${ticket.ticketNumber}`,
            message: assignmentNotesChanged && !isNewAssignmentEvent
              ? "The Manager updated the instructions for this maintenance job."
              : `A maintenance job at ${ticket.location} has been assigned to you. Open Assigned Jobs to review the details.`,
            targetPath: "/repairer/jobs",
            relatedTicket: ticket._id,
          }),
        ];

        if (isNewAssignmentEvent && ticket.reporter) {
          assignmentNotifications.push(
            createNotifications([ticket.reporter], {
              category: "assignment",
              title: `Repairer assigned: ${ticket.ticketNumber}`,
              message: "A repairer has been assigned to your maintenance ticket. You can follow the repair progress from My Tickets.",
              targetPath: "/report/tickets",
              relatedTicket: ticket._id,
            }),
          );
        }

        if (wasReassigned) {
          assignmentNotifications.push(
            createNotifications([previousRepairer], {
              category: "assignment",
              title: `Job reassigned: ${ticket.ticketNumber}`,
              message: "This maintenance job has been reassigned and is no longer in your assigned workload.",
              targetPath: "/repairer/overview",
              relatedTicket: ticket._id,
            }),
          );
        }

        await Promise.all(assignmentNotifications);
      }

      return res.status(200).json({
        message: wasReassigned
          ? "Ticket reassigned successfully."
          : !previousRepairer
            ? "Ticket assigned successfully."
            : assignmentNotesChanged
              ? "Assignment instructions updated successfully."
              : "The ticket is already assigned to this repairer.",
        ticket: removeTicketEmailMetadata(ticket),
      });
    } catch (error) {
      console.error("Ticket assignment failed:", error.message);

      return res.status(500).json({
        message: "Unable to assign ticket.",
      });
    }
  },
);

// ========================================
// REPAIRER: ACKNOWLEDGE ASSIGNMENT
// ========================================

router.patch(
  "/:id/assignment-acknowledge",
  requireAuth,
  requireRole("repairer"),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid ticket ID.",
        });
      }

      const ticket = await Ticket.findById(req.params.id);

      if (!ticket) {
        return res.status(404).json({
          message: "Ticket not found.",
        });
      }

      if (
        !ticket.assignedRepairer ||
        ticket.assignedRepairer.toString() !== req.user._id.toString()
      ) {
        return res.status(403).json({
          message: "You can only acknowledge jobs assigned to you.",
        });
      }

      if (!ticket.assignmentNotificationPending) {
        return res.status(200).json({
          message:
            "This assignment notification has already been acknowledged.",
        });
      }

      ticket.assignmentNotificationPending = false;
      ticket.assignmentNotificationAcknowledgedAt = new Date();

      await ticket.save();

      return res.status(200).json({
        message: "Assignment acknowledged successfully.",
      });
    } catch (error) {
      console.error("Assignment acknowledgement failed:", error.message);

      return res.status(500).json({
        message: "Unable to acknowledge assignment.",
      });
    }
  },
);

// ========================================
// REPAIRER: UPDATE THE STATUS OF AN ASSIGNED JOB
// ========================================

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("repairer"),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid ticket ID.",
        });
      }

      const body = req.body || {};

      if (!["In Progress", "Work Completed"].includes(body.status)) {
        return res.status(400).json({
          message: "Repairers can only set jobs to In Progress or Work Completed.",
        });
      }

      const ticket = await Ticket.findById(req.params.id);

      if (!ticket) {
        return res.status(404).json({
          message: "Ticket not found.",
        });
      }

      if (
        !ticket.assignedRepairer ||
        ticket.assignedRepairer.toString() !== req.user._id.toString()
      ) {
        return res.status(403).json({
          message: "You can only update jobs assigned to your account.",
        });
      }

      const expectedNextStatus = nextStatus[ticket.status];

      if (
        !["In Progress", "Work Completed"].includes(expectedNextStatus) ||
        body.status !== expectedNextStatus
      ) {
        return res.status(409).json({
          message: expectedNextStatus
            ? `This job must move from ${ticket.status} to ${expectedNextStatus} next.`
            : "This job is no longer available for repairer status updates.",
        });
      }

      const previousStatus = ticket.status;
      ticket.status = body.status;
      await persistTicketMutation({
        ticket,
        actor: req.user,
        events: [{
          eventType: "status_changed",
          previousValue: previousStatus,
          newValue: ticket.status,
        }],
      });
      await ticket.populate("assignedRepairer", "name email");

      const statusNotifications = [];

      if (ticket.reporter) {
        statusNotifications.push(
          createNotifications([ticket.reporter], {
            category: "ticket_status",
            title: body.status === "In Progress"
              ? `Work started: ${ticket.ticketNumber}`
              : `Work completed: ${ticket.ticketNumber}`,
            message: body.status === "In Progress"
              ? "The assigned repairer has started working on your maintenance ticket."
              : "The repairer has marked the work as completed. The Facility Manager will review it before the ticket is resolved.",
            targetPath: "/report/tickets",
            relatedTicket: ticket._id,
          }),
        );
      }

      if (body.status === "In Progress") {
        statusNotifications.push(
          notifyManagers({
            category: "ticket_status",
            title: `Work started: ${ticket.ticketNumber}`,
            message: "The assigned repairer has started work on this maintenance ticket.",
            targetPath: "/manager/tickets",
            relatedTicket: ticket._id,
          }),
        );
      } else {
        statusNotifications.push(
          notifyManagers({
            category: "ticket_status",
            title: `Work completed: ${ticket.ticketNumber}`,
            message: "The repairer has marked this ticket's work as completed. It is ready for Manager review.",
            targetPath: "/manager/tickets",
            relatedTicket: ticket._id,
          }),
        );
      }

      await Promise.all(statusNotifications);

      return res.status(200).json({
        message: `Job successfully moved to ${ticket.status}.`,
        ticket,
      });
    } catch (error) {
      console.error("Repairer ticket status update failed:", error.message);

      return res.status(500).json({
        message: "Unable to update this job status.",
      });
    }
  },
);

// ========================================
// MANAGER: UPDATE TICKET STATUS AND PRIORITY
// ========================================

router.patch(
  "/:id/manage",
  requireAuth,
  requireRole("manager"),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid ticket ID.",
        });
      }

      const body = req.body || {};

      const hasStatus = Object.prototype.hasOwnProperty.call(body, "status");

      const hasPriority = Object.prototype.hasOwnProperty.call(
        body,
        "priority",
      );

      if (!hasStatus && !hasPriority) {
        return res.status(400).json({
          message: "Provide a status or priority to update.",
        });
      }

      if (hasStatus && !validStatuses.includes(body.status)) {
        return res.status(400).json({
          message: "Please select a valid ticket status.",
        });
      }

      if (hasStatus && body.status !== "Resolved") {
        return res.status(403).json({
          message: "Only the manager can mark completed work as Resolved.",
        });
      }

      if (
        hasPriority &&
        body.priority !== null &&
        body.priority !== "" &&
        !validPriorities.includes(body.priority)
      ) {
        return res.status(400).json({
          message: "Please select a valid ticket priority.",
        });
      }

      const ticket = await Ticket.findById(req.params.id);

      if (!ticket) {
        return res.status(404).json({
          message: "Ticket not found.",
        });
      }

      let didResolve = false;
      const previousStatus = ticket.status;
      const previousPriority = ticket.priority;

      if (hasStatus && body.status !== ticket.status) {
        if (ticket.status !== "Work Completed" || body.status !== "Resolved") {
          return res.status(409).json({
            message:
              "A ticket must be marked Work Completed by its assigned repairer before the manager can resolve it.",
          });
        }

        if (!ticket.assignedRepairer) {
          return res.status(409).json({
            message:
              "This ticket must have an assigned repairer before it can be resolved.",
          });
        }

        ticket.status = "Resolved";
        ticket.resolvedAt = new Date();
        ticket.resolutionEmailSentAt = null;
        didResolve = true;
      }

      if (hasPriority) {
        ticket.priority = body.priority === "" ? null : body.priority;
      }

      const ticketEvents = [];

      if (didResolve) {
        ticketEvents.push({
          eventType: "status_changed",
          previousValue: previousStatus,
          newValue: ticket.status,
        });
      }

      if (hasPriority && previousPriority !== ticket.priority) {
        ticketEvents.push({
          eventType: "priority_changed",
          previousValue: previousPriority,
          newValue: ticket.priority,
        });
      }

      await persistTicketMutation({
        ticket,
        actor: req.user,
        events: ticketEvents,
      });

      await ticket.populate("assignedRepairer", "name email");

      // A failed delivery can be retried by repeating the explicit Resolved action.
      if (
        hasStatus &&
        body.status === "Resolved" &&
        ticket.resolvedAt &&
        !ticket.resolutionEmailSentAt &&
        ticket.reporter
      ) {
        const reporter = await User.findById(ticket.reporter).select("name email");

        if (reporter && reporter.email) {
          const resolutionEventTime = new Date(ticket.resolvedAt).getTime();
          const resolutionEmailSent = await deliverTicketEmailSafely(
            "ticket-resolved",
            ticket.ticketNumber,
            () =>
              sendTicketResolvedEmail({
                to: reporter.email,
                reporterName: reporter.name,
                ticket,
                idempotencyKey:
                  "ticket-resolved:" +
                  ticket._id.toString() +
                  ":" +
                  resolutionEventTime,
              }),
          );

          if (resolutionEmailSent) {
            await markTicketEmailSent(ticket, "resolutionEmailSentAt");
          }
        }
      }

      if (didResolve) {
        const resolutionNotifications = [];

        if (ticket.reporter) {
          resolutionNotifications.push(
            createNotifications([ticket.reporter], {
              category: "ticket_status",
              title: `Ticket resolved: ${ticket.ticketNumber}`,
              message: "The Facility Manager has reviewed the completed work and resolved your maintenance ticket.",
              targetPath: "/report/tickets",
              relatedTicket: ticket._id,
            }),
          );
        }

        if (ticket.assignedRepairer) {
          resolutionNotifications.push(
            createNotifications([ticket.assignedRepairer], {
              category: "ticket_status",
              title: `Ticket resolved: ${ticket.ticketNumber}`,
              message: "The Facility Manager has reviewed and resolved this completed maintenance job.",
              targetPath: "/repairer/history",
              relatedTicket: ticket._id,
            }),
          );
        }

        await Promise.all(resolutionNotifications);
      }

      return res.status(200).json({
        message: "Ticket updated successfully.",
        ticket: removeTicketEmailMetadata(ticket),
      });
    } catch (error) {
      console.error("Manager ticket update failed:", error.message);

      return res.status(500).json({
        message: "Unable to update ticket.",
      });
    }
  },
);

// ========================================
// VIEW A PROFILE PARTICIPATING IN A TICKET
// ========================================

router.get(
  "/:id/participants/:participantId/profile",
  requireAuth,
  async (req, res) => {
    try {
      const { id: ticketId, participantId } = req.params;

      if (
        !mongoose.Types.ObjectId.isValid(ticketId) ||
        !mongoose.Types.ObjectId.isValid(participantId)
      ) {
        return res.status(400).json({
          message: "Invalid ticket or participant ID.",
        });
      }

      const ticket = await Ticket.findById(ticketId).select(
        "reporter assignedRepairer",
      );

      if (!ticket) {
        return res.status(404).json({
          message: "Ticket not found.",
        });
      }

      if (
        !canViewTicketParticipantProfile({
          user: req.user,
          ticket,
          participantId,
        })
      ) {
        return res.status(403).json({
          message: "You do not have permission to view this ticket participant's profile.",
        });
      }

      const participant = await User.findById(participantId).select(
        "name username email role isActive profilePhotoUrl",
      );

      if (!participant) {
        return res.status(404).json({
          message: "This ticket participant's account could not be found.",
        });
      }

      return res.json({
        profile: serializeTicketParticipantProfile(participant, req.user.role),
      });
    } catch (error) {
      console.error("Fetching ticket participant profile failed:", error.message);
      return res.status(500).json({
        message: "Unable to load this ticket participant's profile.",
      });
    }
  },
);

// ========================================
// REPORTER: READ-ONLY FACILITY MAINTENANCE BOARD
// ========================================

router.get(
  "/facility-board",
  requireAuth,
  requireRole("reporter"),
  async (req, res) => {
    try {
      const tickets = await Ticket.find({})
        .select("_id ticketNumber location description urgency status createdAt updatedAt reporter")
        .populate("reporter", "name")
        .sort({ createdAt: -1, _id: -1 })
        .lean();

      return res.json(
        tickets.map((ticket) =>
          serializeReporterBoardTicket(ticket, req.user._id),
        ),
      );
    } catch (error) {
      console.error("Fetching Reporter facility board failed:", error.message);
      return res.status(500).json({
        message: "Unable to retrieve the facility maintenance board.",
      });
    }
  },
);

// REPORTER: VIEW THE PROGRESS HISTORY OF THEIR OWN TICKET
router.get(
  "/:id/progress",
  requireAuth,
  requireRole("reporter"),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: "Invalid ticket ID." });
      }

      const ticket = await Ticket.findOne({
        _id: req.params.id,
        reporter: req.user._id,
      }).select("ticketNumber location description urgency status createdAt hasBeenAssigned resolvedAt closedAt closureReason");

      if (!ticket) {
        return res.status(404).json({ message: "Ticket not found." });
      }

      const events = await TicketEvent.find({ ticket: ticket._id })
        .select("eventType previousValue newValue occurredAt")
        .sort({ occurredAt: 1, _id: 1 })
        .lean();

      return res.json(serializeReporterTicketProgress(ticket, events));
    } catch (error) {
      console.error("Fetching Reporter ticket progress failed:", error.message);
      return res.status(500).json({
        message: "Unable to retrieve this ticket's progress history.",
      });
    }
  },
);

router.get("/", requireAuth, async (req, res) => {
  try {
    let filter = {};

    if (req.user.role === "reporter") {
      filter = { reporter: req.user._id };
    } else if (req.user.role === "repairer") {
      filter = { assignedRepairer: req.user._id };
    } else if (req.user.role !== "manager") {
      return res.status(403).json({
        message: "You do not have permission to view tickets.",
      });
    }

    let ticketQuery = Ticket.find(filter)
      .select(
        "-submissionEmailSentAt -assignmentEmailSentAt -resolvedAt -resolutionEmailSentAt",
      )
      .populate("assignedRepairer", "name")
      .sort({ createdAt: -1 });

    // Reporters must never receive private assignment information.
    if (req.user.role === "reporter") {
      ticketQuery = ticketQuery.select(
        "-assignmentNotes -assignmentNotificationPending -assignmentNotificationAt -assignmentNotificationAcknowledgedAt",
      );
    }

    const tickets = await ticketQuery;

    return res.json(tickets);
  } catch (error) {
    console.error("Fetching tickets failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve tickets.",
    });
  }
});

module.exports = router;
