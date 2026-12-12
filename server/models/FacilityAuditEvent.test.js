const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const FacilityAuditEvent = require("./FacilityAuditEvent");

const facilityId = new mongoose.Types.ObjectId();
const actorId = new mongoose.Types.ObjectId();

function validEvent(overrides = {}) {
  return {
    facility: facilityId,
    actor: actorId,
    actorName: "Facility Manager",
    actorRole: "manager",
    action: "floor_renamed",
    targetType: "floor",
    targetId: new mongoose.Types.ObjectId().toString(),
    targetName: "Second Floor",
    changes: [{ field: "name", before: "Level 2", after: "Second Floor" }],
    ...overrides,
  };
}

test("accepts an audit event with actor, target and before/after values", () => {
  const event = new FacilityAuditEvent(validEvent());
  assert.equal(event.validateSync(), undefined);
  assert.equal(event.changes[0].before, "Level 2");
  assert.equal(event.changes[0].after, "Second Floor");
});

test("requires a facility and authenticated actor snapshot", () => {
  const missingFacility = new FacilityAuditEvent(validEvent({ facility: null }));
  assert.ok(missingFacility.validateSync().errors.facility);

  const missingActor = new FacilityAuditEvent(validEvent({ actor: null }));
  assert.ok(missingActor.validateSync().errors.actor);

  const missingActorName = new FacilityAuditEvent(validEvent({ actorName: "" }));
  assert.ok(missingActorName.validateSync().errors.actorName);
});

test("rejects unsupported roles and audit actions", () => {
  const invalidRole = new FacilityAuditEvent(validEvent({ actorRole: "reporter" }));
  assert.ok(invalidRole.validateSync().errors.actorRole);

  const invalidAction = new FacilityAuditEvent(validEvent({ action: "ticket_deleted" }));
  assert.ok(invalidAction.validateSync().errors.action);
});

test("requires a recognised target type and change field", () => {
  const invalidTarget = new FacilityAuditEvent(validEvent({ targetType: "user_password" }));
  assert.ok(invalidTarget.validateSync().errors.targetType);

  const invalidChange = new FacilityAuditEvent(validEvent({
    changes: [{ field: "", before: null, after: "x" }],
  }));
  assert.ok(invalidChange.validateSync().errors["changes.0.field"]);
});

test("accepts audited Manager account access decisions", () => {
  const reporterApproval = new FacilityAuditEvent(validEvent({
    action: "reporter_access_approved",
    targetType: "reporter_access_request",
    changes: [{ field: "requestStatus", before: "pending", after: "approved" }],
  }));
  assert.equal(reporterApproval.validateSync(), undefined);

  const repairerRevocation = new FacilityAuditEvent(validEvent({
    action: "repairer_access_revoked",
    targetType: "repairer_authorization",
    changes: [{ field: "accessStatus", before: "active", after: "revoked" }],
  }));
  assert.equal(repairerRevocation.validateSync(), undefined);
});

test("accepts audited profile photo approval and rejection decisions", () => {
  const approval = new FacilityAuditEvent(validEvent({
    action: "profile_photo_approved",
    targetType: "profile_photo_request",
    changes: [{ field: "requestStatus", before: "pending", after: "approved" }],
  }));
  assert.equal(approval.validateSync(), undefined);

  const rejection = new FacilityAuditEvent(validEvent({
    action: "profile_photo_rejected",
    targetType: "profile_photo_request",
    changes: [{ field: "requestStatus", before: "pending", after: "rejected" }],
  }));
  assert.equal(rejection.validateSync(), undefined);
});

test("accepts audited Repairer email approval, rejection and delivery failure", () => {
  const approval = new FacilityAuditEvent(validEvent({
    action: "repairer_email_change_approved",
    targetType: "email_change_request",
    changes: [{ field: "requestStage", before: "manager_approval", after: "verification" }],
  }));
  assert.equal(approval.validateSync(), undefined);

  const rejection = new FacilityAuditEvent(validEvent({
    action: "repairer_email_change_rejected",
    targetType: "email_change_request",
    changes: [{ field: "requestStatus", before: "pending", after: "rejected" }],
  }));
  assert.equal(rejection.validateSync(), undefined);

  const deliveryFailure = new FacilityAuditEvent(validEvent({
    action: "repairer_email_verification_delivery_failed",
    targetType: "email_change_request",
    changes: [{ field: "requestStage", before: "verification", after: "manager_approval" }],
  }));
  assert.equal(deliveryFailure.validateSync(), undefined);
});

test("rejects an unsupported management audit action", () => {
  const event = new FacilityAuditEvent(validEvent({
    action: "password_exposed",
    targetType: "reporter_access_request",
  }));
  assert.ok(event.validateSync().errors.action);
});

test("limits one audit event to 120 change entries", () => {
  const event = new FacilityAuditEvent(validEvent({
    changes: Array.from({ length: 121 }, (_, index) => ({
      field: "field-" + index,
      before: null,
      after: index,
    })),
  }));
  assert.ok(event.validateSync().errors.changes);
});

test("prevents existing audit events from being updated or deleted", async () => {
  const immutableMessage = /append-only and cannot be modified or deleted/;
  const event = new FacilityAuditEvent(validEvent());
  event.isNew = false;

  await assert.rejects(event.save(), immutableMessage);
  await assert.rejects(event.deleteOne(), immutableMessage);

  const queryMutations = [
    () => FacilityAuditEvent.updateOne({}, { $set: { targetName: "changed" } }),
    () => FacilityAuditEvent.updateMany({}, { $set: { targetName: "changed" } }),
    () => FacilityAuditEvent.findOneAndUpdate({}, { $set: { targetName: "changed" } }),
    () => FacilityAuditEvent.replaceOne({}, validEvent()),
    () => FacilityAuditEvent.findOneAndReplace({}, validEvent()),
    () => FacilityAuditEvent.deleteOne({}),
    () => FacilityAuditEvent.deleteMany({}),
    () => FacilityAuditEvent.findOneAndDelete({}),
  ];

  for (const buildMutation of queryMutations) {
    await assert.rejects(buildMutation().exec(), immutableMessage);
  }

  await assert.rejects(
    FacilityAuditEvent.bulkWrite([
      {
        updateOne: {
          filter: {},
          update: { $set: { targetName: "changed" } },
        },
      },
    ]),
    immutableMessage,
  );
});
