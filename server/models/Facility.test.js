const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Facility = require("./Facility");
const { DEFAULT_SPACE_TYPES, SINGLE_FACILITY_KEY } = require("../constants/facility");

function makeFacility(overrides = {}) {
  return new Facility({
    name: "Example Facility",
    address: "10 Main Street",
    city: "Accra",
    region: "Greater Accra",
    country: "Ghana",
    createdBy: new mongoose.Types.ObjectId(),
    ...overrides,
  });
}

function addFloor(facility, name, sortOrder = facility.floors.length) {
  const floor = facility.floors.create({
    name,
    sortOrder,
    status: "active",
  });
  facility.floors.push(floor);
  return floor;
}

function addSpaceType(facility, name = "Room", source = "predefined") {
  const type = facility.spaceTypes.create({ name, source, status: "active" });
  facility.spaceTypes.push(type);
  return type;
}

function addSpace(facility, floor, spaceType, name) {
  facility.spaces.push({
    floorId: floor._id,
    spaceTypeId: spaceType._id,
    name,
    status: "active",
  });
}

test("new facility defaults to the single-facility key and draft setup", () => {
  const facility = makeFacility();

  assert.equal(facility.singletonKey, SINGLE_FACILITY_KEY);
  assert.equal(facility.setupStatus, "draft");
  assert.equal(facility.floors.length, 0);
  assert.equal(facility.spaceTypes.length, 0);
  assert.equal(facility.spaces.length, 0);
});

test("the built-in space type list contains the agreed common categories", () => {
  assert.deepEqual(DEFAULT_SPACE_TYPES, [
    "Washroom",
    "Room",
    "Office",
    "Corridor",
    "Store",
    "Reception",
    "Staircase",
    "Kitchen",
  ]);
});

test("facility requires its official name and physical location fields", async () => {
  const facility = new Facility({
    createdBy: new mongoose.Types.ObjectId(),
  });

  await assert.rejects(facility.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors.name);
    assert.ok(error.errors.address);
    assert.ok(error.errors.city);
    assert.ok(error.errors.region);
    assert.ok(error.errors.country);
    assert.equal(error.errors.createdBy, undefined);
    return true;
  });
});

test("facility requires a creator reference", async () => {
  const facility = new Facility({
    name: "Example Facility",
    address: "10 Main Street",
    city: "Accra",
    region: "Greater Accra",
    country: "Ghana",
  });

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors.createdBy);
    return true;
  });
});

test("facility accepts valid core information and optional contact details", async () => {
  const facility = makeFacility({
    contactEmail: "FACILITY@EXAMPLE.TEST",
    contactPhone: "+233200000000",
    description: "A test building.",
  });

  await assert.doesNotReject(facility.validate());
  assert.equal(facility.contactEmail, "facility@example.test");
});

test("facility rejects an invalid optional contact email", async () => {
  const facility = makeFacility({ contactEmail: "not-an-email" });

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors.contactEmail);
    return true;
  });
});

test("facility allows predefined and custom space type sources", async () => {
  const facility = makeFacility();
  addSpaceType(facility, "Washroom", "predefined");
  addSpaceType(facility, "Generator Room", "custom");

  await assert.doesNotReject(facility.validate());
});



test("facility rejects duplicate active space type names ignoring case", async () => {
  const facility = makeFacility();
  addSpaceType(facility, "Generator Room", "custom");
  addSpaceType(facility, " generator   room ", "custom");

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors.spaceTypes);
    assert.match(error.errors.spaceTypes.message, /unique/i);
    return true;
  });
});

test("facility rejects duplicate active floor names ignoring case", async () => {
  const facility = makeFacility();
  addFloor(facility, "First Floor");
  addFloor(facility, " first   floor ");

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors.floors);
    assert.match(error.errors.floors.message, /unique/i);
    return true;
  });
});

test("facility allows the same space name on different floors", async () => {
  const facility = makeFacility();
  const first = addFloor(facility, "First Floor");
  const second = addFloor(facility, "Second Floor", 1);
  const room = addSpaceType(facility, "Room");

  addSpace(facility, first, room, "Room 101");
  addSpace(facility, second, room, "Room 101");

  await assert.doesNotReject(facility.validate());
});

test("facility rejects duplicate active space names on the same floor", async () => {
  const facility = makeFacility();
  const floor = addFloor(facility, "Ground Floor");
  const room = addSpaceType(facility, "Room");

  addSpace(facility, floor, room, "Room 01");
  addSpace(facility, floor, room, " room   01 ");

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors.spaces);
    assert.match(error.errors.spaces.message, /unique/i);
    return true;
  });
});

test("active spaces cannot belong to archived floors", async () => {
  const facility = makeFacility();
  const floor = addFloor(facility, "Ground Floor");
  const room = addSpaceType(facility, "Room");

  floor.status = "archived";
  floor.archivedAt = new Date();
  addSpace(facility, floor, room, "Room 01");

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors["spaces.0.floorId"]);
    return true;
  });
});

test("completed facility requires an active floor, an active space and completion date", async () => {
  const facility = makeFacility({ setupStatus: "complete" });

  await assert.rejects(facility.validate(), (error) => {
    assert.ok(error.errors.floors);
    assert.ok(error.errors.spaces);
    assert.ok(error.errors.setupCompletedAt);
    return true;
  });
});

test("completed facility accepts a valid initial floor and space", async () => {
  const facility = makeFacility({
    setupStatus: "complete",
    setupCompletedAt: new Date(),
  });
  const floor = addFloor(facility, "Ground Floor");
  const room = addSpaceType(facility, "Room");
  addSpace(facility, floor, room, "Reception");

  await assert.doesNotReject(facility.validate());
});
