const mongoose = require("mongoose");
const Facility = require("../models/Facility");
const FacilityAuditEvent = require("../models/FacilityAuditEvent");
const { SINGLE_FACILITY_KEY } = require("../constants/facility");

function auditDocument(facilityId, actor, event) {
  if (!facilityId || !actor?._id || actor.role !== "manager") {
    throw new Error("A Manager and facility are required for an audited change.");
  }

  return {
    facility: facilityId,
    actor: actor._id,
    actorName: actor.name,
    actorRole: actor.role,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId || "",
    targetName: event.targetName || "",
    changes: Array.isArray(event.changes) ? event.changes : [],
  };
}

async function createFacilityAuditEvent(facilityId, actor, event, session) {
  const [record] = await FacilityAuditEvent.create(
    [auditDocument(facilityId, actor, event)],
    { session },
  );
  return record;
}

// Persist a facility configuration change and its audit record atomically.
async function saveFacilityMutation(facility, actor, event) {
  if (!facility) {
    throw new Error("A facility is required for an audited change.");
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      await facility.save({ session });
      await createFacilityAuditEvent(facility._id, actor, event, session);
    });
  } finally {
    await session.endSession();
  }

  return facility;
}

// Use the same append-only facility audit stream for important Manager access
// decisions. The managed record and its audit event commit or roll back together.
async function withFacilityManagementAudit(actor, event, mutation) {
  if (!actor?._id || actor.role !== "manager") {
    throw new Error("Only a Manager can record a management change.");
  }
  if (typeof mutation !== "function") {
    throw new Error("A management mutation callback is required.");
  }

  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const facility = await Facility.findOne({
        singletonKey: SINGLE_FACILITY_KEY,
      })
        .select("_id")
        .session(session);

      if (!facility) {
        throw new Error("Register the facility before making audited management changes.");
      }

      result = await mutation(session);
      await createFacilityAuditEvent(facility._id, actor, event, session);
    });
  } finally {
    await session.endSession();
  }

  return result;
}

module.exports = {
  createFacilityAuditEvent,
  saveFacilityMutation,
  withFacilityManagementAudit,
};
