const mongoose = require("mongoose");
const FacilityAuditEvent = require("../models/FacilityAuditEvent");

// Persist the facility change and its audit record atomically. If either write
// fails, neither is committed, so a successful management change is auditable.
async function saveFacilityMutation(facility, actor, event) {
  if (!facility || !actor?._id || actor.role !== "manager") {
    throw new Error("A Manager and facility are required for an audited change.");
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      await facility.save({ session });

      await FacilityAuditEvent.create(
        [{
          facility: facility._id,
          actor: actor._id,
          actorName: actor.name,
          actorRole: actor.role,
          action: event.action,
          targetType: event.targetType,
          targetId: event.targetId || "",
          targetName: event.targetName || "",
          changes: Array.isArray(event.changes) ? event.changes : [],
        }],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  return facility;
}

async function createFacilityWithAudit(facility, actor, event) {
  return saveFacilityMutation(facility, actor, event);
}

module.exports = {
  createFacilityWithAudit,
  saveFacilityMutation,
};
