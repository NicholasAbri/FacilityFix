const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Ticket = require("./Ticket");

function makeTicket(overrides = {}) {
  return new Ticket({
    ticketNumber: "#FFX-26-000001",
    location: "Ground Floor · Office · Main Office",
    description: "The ceiling light is not working.",
    reporter: new mongoose.Types.ObjectId(),
    ...overrides,
  });
}

test("legacy ticket locations remain valid without catalogue references", async () => {
  const ticket = makeTicket({ location: "Old Building, Room 2" });

  await assert.doesNotReject(ticket.validate());
  assert.equal(ticket.locationType, "legacy");
  assert.equal(ticket.locationReviewStatus, "not_required");
});

test("registered locations require stable facility, floor, type and space references", async () => {
  const ticket = makeTicket({
    locationType: "registered",
    facilityId: new mongoose.Types.ObjectId(),
    floorId: new mongoose.Types.ObjectId(),
    spaceTypeId: new mongoose.Types.ObjectId(),
    spaceId: new mongoose.Types.ObjectId(),
    locationSnapshot: {
      facilityName: "Example Facility",
      floorName: "Ground Floor",
      spaceTypeName: "Office",
      spaceName: "Main Office",
      displayText: "Ground Floor · Office · Main Office",
    },
  });

  await assert.doesNotReject(ticket.validate());
  assert.equal(ticket.locationReviewStatus, "not_required");
});

test("registered locations reject missing stable references", async () => {
  const ticket = makeTicket({ locationType: "registered" });

  await assert.rejects(ticket.validate(), (error) => {
    assert.ok(error.errors.facilityId);
    assert.ok(error.errors.floorId);
    assert.ok(error.errors.spaceTypeId);
    assert.ok(error.errors.spaceId);
    return true;
  });
});

test("unlisted locations require a facility, description and review state", async () => {
  const ticket = makeTicket({
    location: "Location not listed: beside the loading bay",
    locationType: "unlisted",
    facilityId: new mongoose.Types.ObjectId(),
    locationSnapshot: {
      facilityName: "Example Facility",
      description: "beside the loading bay",
      displayText: "Location not listed: beside the loading bay",
    },
    locationReviewStatus: "pending",
  });

  await assert.doesNotReject(ticket.validate());
});

test("unlisted locations cannot be saved without a description and facility reference", async () => {
  const ticket = makeTicket({
    locationType: "unlisted",
    locationReviewStatus: "pending",
  });

  await assert.rejects(ticket.validate(), (error) => {
    assert.ok(error.errors.facilityId);
    assert.ok(error.errors["locationSnapshot.description"]);
    return true;
  });
});
