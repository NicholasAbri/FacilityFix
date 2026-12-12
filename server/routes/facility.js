const express = require("express");
const mongoose = require("mongoose");

const Facility = require("../models/Facility");
const FacilityAuditEvent = require("../models/FacilityAuditEvent");
const { saveFacilityMutation } = require("../services/facilityAudit");
const { DEFAULT_SPACE_TYPES, SINGLE_FACILITY_KEY, normalizeName } = require("../constants/facility");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

const MANAGER_ONLY = requireRole("manager");
const FACILITY_FIELDS = [
  "name",
  "address",
  "city",
  "region",
  "country",
  "description",
  "contactEmail",
  "contactPhone",
];

function displayName(value) {
  return typeof value === "string"
    ? value.trim().replace(/\s+/g, " ")
    : "";
}

function validId(value) {
  return typeof value === "string" && mongoose.Types.ObjectId.isValid(value);
}

function validationError(message, status = 400, details) {
  return {
    status,
    body: {
      message,
      ...(details ? { details } : {}),
    },
  };
}

function readFacilityFields(body, { requireAll = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Provide facility information." };
  }

  const unknownFields = Object.keys(body).filter(
    (field) => !FACILITY_FIELDS.includes(field),
  );

  if (unknownFields.length) {
    return {
      error: "Unsupported facility fields were provided.",
      details: unknownFields,
    };
  }

  const values = {};

  for (const field of FACILITY_FIELDS) {
    const required = ["name", "address", "city", "region", "country"].includes(field);

    if (!Object.prototype.hasOwnProperty.call(body, field)) {
      if (requireAll && required) {
        return { error: "The facility " + field + " is required." };
      }
      continue;
    }

    if (typeof body[field] !== "string") {
      return { error: "The facility " + field + " must be text." };
    }

    const value = displayName(body[field]);
    const maxLengths = {
      name: 150,
      address: 250,
      city: 100,
      region: 100,
      country: 100,
      description: 800,
      contactEmail: 254,
      contactPhone: 40,
    };

    if (required && !value) {
      return { error: "The facility " + field + " cannot be empty." };
    }

    if (value.length > maxLengths[field]) {
      return {
        error: "The facility " + field + " cannot exceed " + maxLengths[field] + " characters.",
      };
    }

    if (field === "contactEmail" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return { error: "Enter a valid facility contact email address." };
    }

    values[field] = field === "contactEmail" ? value.toLowerCase() : value;
  }

  return { values };
}

function serializeFacility(facility, includeArchived = false) {
  const isVisible = (item) => includeArchived || item.status === "active";

  const spaceTypes = facility.spaceTypes
    .filter(isVisible)
    .map((type) => ({
      id: type._id.toString(),
      name: type.name,
      source: type.source,
      status: type.status,
      archivedAt: type.archivedAt,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const visibleSpaces = facility.spaces
    .filter(isVisible)
    .map((space) => {
      const type = facility.spaceTypes.id(space.spaceTypeId);

      return {
        id: space._id.toString(),
        floorId: space.floorId.toString(),
        spaceTypeId: space.spaceTypeId.toString(),
        spaceTypeName: type ? type.name : "Unknown",
        name: space.name,
        description: space.description || "",
        status: space.status,
        archivedAt: space.archivedAt,
        createdAt: space.createdAt,
        updatedAt: space.updatedAt,
      };
    });

  const floors = facility.floors
    .filter(isVisible)
    .map((floor) => ({
      id: floor._id.toString(),
      name: floor.name,
      sortOrder: floor.sortOrder,
      status: floor.status,
      archivedAt: floor.archivedAt,
      spaces: visibleSpaces
        .filter((space) => space.floorId === floor._id.toString())
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  return {
    id: facility._id.toString(),
    name: facility.name,
    address: facility.address,
    city: facility.city,
    region: facility.region,
    country: facility.country,
    description: facility.description || "",
    contactEmail: facility.contactEmail || "",
    contactPhone: facility.contactPhone || "",
    logoUrl: facility.logoUrl || "",
    setupStatus: facility.setupStatus,
    setupCompletedAt: facility.setupCompletedAt,
    spaceTypes,
    floors,
    counts: {
      floors: facility.floors.filter((floor) => floor.status === "active").length,
      spaces: facility.spaces.filter((space) => space.status === "active").length,
    },
    createdAt: facility.createdAt,
    updatedAt: facility.updatedAt,
  };
}

async function loadFacility() {
  return Facility.findOne({ singletonKey: SINGLE_FACILITY_KEY });
}

function sendModelError(res, error, fallbackMessage) {
  if (error && error.code === 11000) {
    return res.status(409).json({
      message: "A FacilityFix facility has already been registered.",
    });
  }

  if (error && error.name === "ValidationError") {
    return res.status(400).json({
      message: error.message || fallbackMessage,
    });
  }

  console.error(fallbackMessage, error?.message || error);
  return res.status(500).json({ message: fallbackMessage });
}

function findActiveFloor(facility, floorId) {
  const floor = facility.floors.id(floorId);
  return floor && floor.status === "active" ? floor : null;
}

function findActiveSpaceType(facility, spaceTypeId) {
  const type = facility.spaceTypes.id(spaceTypeId);
  return type && type.status === "active" ? type : null;
}

function activeNameExists(items, name, excludedId = null) {
  const key = normalizeName(name);

  return items.some((item) => (
    item.status === "active" &&
    item._id.toString() !== excludedId &&
    normalizeName(item.name) === key
  ));
}

// Manager-only, append-only audit history for important facility changes.
router.get("/audit", MANAGER_ONLY, async (req, res) => {
  try {
    const facility = await loadFacility();
    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "Audit page size must be between 1 and 100." });
    }

    const filter = { facility: facility._id };
    if (req.query.cursor) {
      if (!validId(req.query.cursor)) {
        return res.status(400).json({ message: "Invalid audit cursor." });
      }

      const cursorEvent = await FacilityAuditEvent.findOne({
        _id: req.query.cursor,
        facility: facility._id,
      }).select("createdAt");

      if (!cursorEvent) {
        return res.status(400).json({ message: "The audit cursor is not valid for this facility." });
      }

      filter.$or = [
        { createdAt: { $lt: cursorEvent.createdAt } },
        { createdAt: cursorEvent.createdAt, _id: { $lt: cursorEvent._id } },
      ];
    }

    const records = await FacilityAuditEvent.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = records.length > limit;
    const events = records.slice(0, limit).map((event) => ({
      id: event._id.toString(),
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId,
      targetName: event.targetName,
      actorName: event.actorName,
      actorRole: event.actorRole,
      changes: event.changes || [],
      createdAt: event.createdAt,
    }));

    return res.json({
      events,
      hasMore,
      nextCursor: hasMore ? events[events.length - 1].id : null,
    });
  } catch (error) {
    console.error("Facility audit history failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve facility audit history." });
  }
});

// Manager-only setup state is useful to the first-login onboarding flow.
router.get("/setup/status", MANAGER_ONLY, async (req, res) => {
  try {
    const facility = await loadFacility();

    if (!facility) {
      return res.json({
        exists: false,
        setupStatus: "not_started",
        canResume: false,
        counts: { floors: 0, spaces: 0 },
      });
    }

    const activeFloors = facility.floors.filter((floor) => floor.status === "active");
    const activeSpaces = facility.spaces.filter((space) => space.status === "active");

    return res.json({
      exists: true,
      setupStatus: facility.setupStatus,
      canResume: facility.setupStatus !== "complete",
      counts: {
        floors: activeFloors.length,
        spaces: activeSpaces.length,
      },
      missingRequirements: {
        facilityDetails: !(
          facility.name &&
          facility.address &&
          facility.city &&
          facility.region &&
          facility.country
        ),
        floor: activeFloors.length === 0,
        space: activeSpaces.length === 0,
      },
    });
  } catch (error) {
    console.error("Facility setup status failed:", error.message);
    return res.status(500).json({
      message: "Unable to retrieve facility setup status.",
    });
  }
});

// Create the one facility record. Only the provisioned Manager can do this.
router.post("/", MANAGER_ONLY, async (req, res) => {
  try {
    const parsed = readFacilityFields(req.body, { requireAll: true });

    if (parsed.error) {
      return res.status(400).json({ message: parsed.error, details: parsed.details });
    }

    const existing = await loadFacility();

    if (existing) {
      return res.status(409).json({
        message: "The facility has already been registered. Update its information instead.",
      });
    }

    const actor = req.user._id;

    const facility = new Facility({
      singletonKey: SINGLE_FACILITY_KEY,
      ...parsed.values,
      setupStatus: "draft",
      createdBy: actor,
      updatedBy: actor,
      spaceTypes: DEFAULT_SPACE_TYPES.map((name) => ({
        name,
        source: "predefined",
        status: "active",
        createdBy: actor,
        updatedBy: actor,
      })),
    });

    await saveFacilityMutation(facility, req.user, {
      action: "facility_created",
      targetType: "facility",
      targetId: facility._id.toString(),
      targetName: facility.name,
      changes: [
        ...FACILITY_FIELDS.map((field) => ({
          field,
          before: null,
          after: facility[field] || "",
        })),
        { field: "setupStatus", before: null, after: "draft" },
      ],
    });

    return res.status(201).json({
      message: "Facility details saved. Continue by adding the building floors.",
      facility: serializeFacility(facility, true),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to register the facility.");
  }
});

// All three roles can view the facility. Only Managers can request archived records.
router.get("/", async (req, res) => {
  try {
    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({
        message: "The facility has not been registered yet.",
        setupStatus: "not_started",
      });
    }

    if (facility.setupStatus !== "complete" && req.user.role !== "manager") {
      return res.status(409).json({
        message: "Facility setup has not been completed.",
        setupStatus: facility.setupStatus,
      });
    }

    const includeArchived =
      req.user.role === "manager" && req.query.includeArchived === "true";

    return res.json({
      facility: serializeFacility(facility, includeArchived),
    });
  } catch (error) {
    console.error("Facility retrieval failed:", error.message);
    return res.status(500).json({
      message: "Unable to retrieve facility information.",
    });
  }
});

// Update official facility details. Optional fields may be completed later.
router.patch("/", MANAGER_ONLY, async (req, res) => {
  try {
    const parsed = readFacilityFields(req.body);

    if (parsed.error) {
      return res.status(400).json({ message: parsed.error, details: parsed.details });
    }

    if (!Object.keys(parsed.values).length) {
      return res.status(400).json({
        message: "Provide at least one facility field to update.",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({
        message: "Register the facility before updating its information.",
      });
    }

    const changes = Object.entries(parsed.values)
      .filter(([field, value]) => String(facility[field] ?? "") !== String(value ?? ""))
      .map(([field, value]) => ({
        field,
        before: facility[field] ?? "",
        after: value,
      }));

    if (!changes.length) {
      return res.json({
        message: "Facility information is already up to date.",
        facility: serializeFacility(facility, true),
      });
    }

    Object.assign(facility, parsed.values);
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "facility_updated",
      targetType: "facility",
      targetId: facility._id.toString(),
      targetName: facility.name,
      changes,
    });

    return res.json({
      message: "Facility information updated successfully.",
      facility: serializeFacility(facility, true),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to update facility information.");
  }
});

// Add a floor. New floors are appended to the current display order.
router.post("/floors", MANAGER_ONLY, async (req, res) => {
  try {
    const name = displayName(req.body?.name);

    if (!name || name.length > 100) {
      return res.status(400).json({
        message: "Enter a floor name (maximum 100 characters).",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Register the facility first." });
    }

    if (activeNameExists(facility.floors, name)) {
      return res.status(409).json({
        message: "An active floor with this name already exists.",
      });
    }

    const activeOrders = facility.floors
      .filter((floor) => floor.status === "active")
      .map((floor) => floor.sortOrder);

    const nextOrder = activeOrders.length ? Math.max(...activeOrders) + 1 : 0;

    facility.floors.push({
      name,
      sortOrder: nextOrder,
      status: "active",
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    const floor = facility.floors[facility.floors.length - 1];
    await saveFacilityMutation(facility, req.user, {
      action: "floor_added",
      targetType: "floor",
      targetId: floor._id.toString(),
      targetName: floor.name,
      changes: [{ field: "floor", before: null, after: {
        id: floor._id.toString(),
        name: floor.name,
        sortOrder: floor.sortOrder,
        status: floor.status,
      } }],
    });

    return res.status(201).json({
      message: "Floor added successfully.",
      floor: {
        id: floor._id.toString(),
        name: floor.name,
        sortOrder: floor.sortOrder,
        status: floor.status,
      },
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to add the floor.");
  }
});

// Reorder all active floors without changing their identities or names.
router.patch("/floors/reorder", MANAGER_ONLY, async (req, res) => {
  try {
    const floorIds = req.body?.floorIds;

    if (!Array.isArray(floorIds) || floorIds.some((id) => !validId(id))) {
      return res.status(400).json({
        message: "Provide the ordered list of active floor IDs.",
      });
    }

    if (new Set(floorIds).size !== floorIds.length) {
      return res.status(400).json({
        message: "A floor can appear only once in the new order.",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const activeFloors = facility.floors.filter((floor) => floor.status === "active");
    const activeIds = activeFloors.map((floor) => floor._id.toString());

    if (
      floorIds.length !== activeIds.length ||
      activeIds.some((id) => !floorIds.includes(id))
    ) {
      return res.status(400).json({
        message: "The new order must include every active floor exactly once.",
      });
    }

    const previousOrder = activeFloors
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((floor) => ({ id: floor._id.toString(), name: floor.name, sortOrder: floor.sortOrder }));

    floorIds.forEach((id, index) => {
      const floor = facility.floors.id(id);
      floor.sortOrder = index;
      floor.updatedBy = req.user._id;
    });

    facility.updatedBy = req.user._id;
    const nextOrder = floorIds.map((id, index) => {
      const floor = facility.floors.id(id);
      return { id: floor._id.toString(), name: floor.name, sortOrder: index };
    });

    if (JSON.stringify(previousOrder.map(({ id }) => id)) === JSON.stringify(nextOrder.map(({ id }) => id))) {
      return res.json({
        message: "Floor display order is already up to date.",
        floors: nextOrder,
      });
    }

    await saveFacilityMutation(facility, req.user, {
      action: "floors_reordered",
      targetType: "location_catalogue",
      targetName: "Floor display order",
      changes: [{ field: "floorOrder", before: previousOrder, after: nextOrder }],
    });

    return res.json({
      message: "Floor display order updated successfully.",
      floors: facility.floors
        .filter((floor) => floor.status === "active")
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((floor) => ({
          id: floor._id.toString(),
          name: floor.name,
          sortOrder: floor.sortOrder,
        })),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to reorder floors.");
  }
});

// Rename an active floor; its stable ID remains unchanged.
router.patch("/floors/:floorId", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.floorId)) {
      return res.status(400).json({ message: "Invalid floor ID." });
    }

    const name = displayName(req.body?.name);

    if (!name || name.length > 100) {
      return res.status(400).json({
        message: "Enter a floor name (maximum 100 characters).",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const floor = facility.floors.id(req.params.floorId);

    if (!floor || floor.status !== "active") {
      return res.status(404).json({ message: "Active floor not found." });
    }

    if (activeNameExists(facility.floors, name, floor._id.toString())) {
      return res.status(409).json({
        message: "An active floor with this name already exists.",
      });
    }

    const previousName = floor.name;
    if (previousName === name) {
      return res.json({
        message: "Floor name is already up to date.",
        floor: {
          id: floor._id.toString(),
          name: floor.name,
          sortOrder: floor.sortOrder,
          status: floor.status,
        },
      });
    }

    floor.name = name;
    floor.updatedBy = req.user._id;
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "floor_renamed",
      targetType: "floor",
      targetId: floor._id.toString(),
      targetName: name,
      changes: [{ field: "name", before: previousName, after: name }],
    });

    return res.json({
      message: "Floor updated successfully.",
      floor: {
        id: floor._id.toString(),
        name: floor.name,
        sortOrder: floor.sortOrder,
        status: floor.status,
      },
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to update the floor.");
  }
});

// A floor can be archived only after its active spaces have been moved or archived.
router.post("/floors/:floorId/archive", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.floorId)) {
      return res.status(400).json({ message: "Invalid floor ID." });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const floor = facility.floors.id(req.params.floorId);

    if (!floor || floor.status !== "active") {
      return res.status(404).json({ message: "Active floor not found." });
    }

    const activeSpaces = facility.spaces.filter(
      (space) =>
        space.status === "active" &&
        space.floorId.toString() === floor._id.toString(),
    );

    if (activeSpaces.length) {
      return res.status(409).json({
        message: "Move or archive all active spaces on this floor before archiving it.",
        activeSpaceCount: activeSpaces.length,
      });
    }

    const activeFloorCount = facility.floors.filter(
      (item) => item.status === "active",
    ).length;

    if (facility.setupStatus === "complete" && activeFloorCount <= 1) {
      return res.status(409).json({
        message: "A completed facility must retain at least one active floor.",
      });
    }

    const previousFloorState = {
      status: floor.status,
      archivedAt: floor.archivedAt,
    };
    floor.status = "archived";
    floor.archivedAt = new Date();
    floor.updatedBy = req.user._id;
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "floor_archived",
      targetType: "floor",
      targetId: floor._id.toString(),
      targetName: floor.name,
      changes: [{
        field: "status",
        before: previousFloorState,
        after: { status: floor.status, archivedAt: floor.archivedAt },
      }],
    });

    return res.json({
      message: "Floor archived. Historical ticket references remain unchanged.",
      floorId: floor._id.toString(),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to archive the floor.");
  }
});

// Rename a custom space type. Built-in categories keep their standard names.
router.patch("/space-types/:spaceTypeId", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.spaceTypeId)) {
      return res.status(400).json({ message: "Invalid space type ID." });
    }

    const name = displayName(req.body?.name);

    if (!name || name.length > 80) {
      return res.status(400).json({
        message: "Enter a space type name (maximum 80 characters).",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const type = facility.spaceTypes.id(req.params.spaceTypeId);

    if (!type || type.status !== "active") {
      return res.status(404).json({ message: "Active space type not found." });
    }

    if (type.source !== "custom") {
      return res.status(403).json({
        message: "Built-in space types cannot be renamed. Add a custom type instead.",
      });
    }

    if (activeNameExists(facility.spaceTypes, name, type._id.toString())) {
      return res.status(409).json({
        message: "An active space type with this name already exists.",
      });
    }

    const previousName = type.name;
    if (previousName === name) {
      return res.json({
        message: "Custom space type name is already up to date.",
        spaceType: {
          id: type._id.toString(),
          name: type.name,
          source: type.source,
          status: type.status,
        },
      });
    }

    type.name = name;
    type.updatedBy = req.user._id;
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "space_type_renamed",
      targetType: "space_type",
      targetId: type._id.toString(),
      targetName: name,
      changes: [{ field: "name", before: previousName, after: name }],
    });

    return res.json({
      message: "Custom space type updated successfully.",
      spaceType: {
        id: type._id.toString(),
        name: type.name,
        source: type.source,
        status: type.status,
      },
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to update the space type.");
  }
});

// A custom type can be archived only after its active spaces are reassigned or archived.
router.post("/space-types/:spaceTypeId/archive", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.spaceTypeId)) {
      return res.status(400).json({ message: "Invalid space type ID." });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const type = facility.spaceTypes.id(req.params.spaceTypeId);

    if (!type || type.status !== "active") {
      return res.status(404).json({ message: "Active space type not found." });
    }

    if (type.source !== "custom") {
      return res.status(403).json({
        message: "Built-in space types cannot be archived.",
      });
    }

    const activeSpaces = facility.spaces.filter(
      (space) =>
        space.status === "active" &&
        space.spaceTypeId.toString() === type._id.toString(),
    );

    if (activeSpaces.length) {
      return res.status(409).json({
        message: "Reassign or archive all active spaces using this type before archiving it.",
        activeSpaceCount: activeSpaces.length,
      });
    }

    const activeTypeCount = facility.spaceTypes.filter(
      (item) => item.status === "active",
    ).length;

    if (facility.setupStatus === "complete" && activeTypeCount <= 1) {
      return res.status(409).json({
        message: "A completed facility must retain at least one active space type.",
      });
    }

    const previousTypeStatus = type.status;
    type.status = "archived";
    type.archivedAt = new Date();
    type.updatedBy = req.user._id;
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "space_type_archived",
      targetType: "space_type",
      targetId: type._id.toString(),
      targetName: type.name,
      changes: [{ field: "status", before: previousTypeStatus, after: type.status }],
    });

    return res.json({
      message: "Custom space type archived.",
      spaceTypeId: type._id.toString(),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to archive the space type.");
  }
});

// Add a Manager-defined custom space type.
router.post("/space-types", MANAGER_ONLY, async (req, res) => {
  try {
    const name = displayName(req.body?.name);

    if (!name || name.length > 80) {
      return res.status(400).json({
        message: "Enter a space type name (maximum 80 characters).",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Register the facility first." });
    }

    if (activeNameExists(facility.spaceTypes, name)) {
      return res.status(409).json({
        message: "An active space type with this name already exists.",
      });
    }

    facility.spaceTypes.push({
      name,
      source: "custom",
      status: "active",
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    facility.updatedBy = req.user._id;
    const type = facility.spaceTypes[facility.spaceTypes.length - 1];
    await saveFacilityMutation(facility, req.user, {
      action: "space_type_added",
      targetType: "space_type",
      targetId: type._id.toString(),
      targetName: type.name,
      changes: [{ field: "spaceType", before: null, after: {
        id: type._id.toString(),
        name: type.name,
        source: type.source,
        status: type.status,
      } }],
    });

    return res.status(201).json({
      message: "Custom space type added successfully.",
      spaceType: {
        id: type._id.toString(),
        name: type.name,
        source: type.source,
        status: type.status,
      },
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to add the custom space type.");
  }
});

// Add one space or a batch of spaces to an active floor. Bulk creation is all-or-nothing.
router.post("/floors/:floorId/spaces", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.floorId)) {
      return res.status(400).json({ message: "Invalid floor ID." });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const floor = findActiveFloor(facility, req.params.floorId);

    if (!floor) {
      return res.status(404).json({ message: "Active floor not found." });
    }

    const isBulk = Object.prototype.hasOwnProperty.call(req.body || {}, "spaces");

    if (isBulk && !Array.isArray(req.body.spaces)) {
      return res.status(400).json({
        message: "The spaces field must be a list.",
      });
    }

    const entries = isBulk ? req.body.spaces : [req.body];

    if (!entries.length || entries.length > 100) {
      return res.status(400).json({
        message: "Add between 1 and 100 spaces per request.",
      });
    }

    const errors = [];
    const namesInRequest = new Set();
    const prepared = [];

    entries.forEach((entry, index) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        errors.push({ index, message: "Enter valid space information." });
        return;
      }

      const name = displayName(entry.name);
      const description = entry.description === undefined
        ? ""
        : displayName(entry.description);
      const spaceTypeId = entry.spaceTypeId;

      if (!name || name.length > 120) {
        errors.push({ index, message: "Space name is required and must not exceed 120 characters." });
        return;
      }

      if (typeof spaceTypeId !== "string" || !validId(spaceTypeId)) {
        errors.push({ index, message: "Select a valid space type." });
        return;
      }

      if (typeof entry.description !== "undefined" && typeof entry.description !== "string") {
        errors.push({ index, message: "Space description must be text." });
        return;
      }

      if (description.length > 500) {
        errors.push({ index, message: "Space description cannot exceed 500 characters." });
        return;
      }

      if (!findActiveSpaceType(facility, spaceTypeId)) {
        errors.push({ index, message: "The selected space type is not active in this facility." });
        return;
      }

      const nameKey = normalizeName(name);

      if (namesInRequest.has(nameKey)) {
        errors.push({ index, message: "This space name is repeated in the current request." });
        return;
      }

      if (
        facility.spaces.some((space) =>
          space.status === "active" &&
          space.floorId.toString() === floor._id.toString() &&
          normalizeName(space.name) === nameKey
        )
      ) {
        errors.push({ index, message: "An active space with this name already exists on this floor." });
        return;
      }

      namesInRequest.add(nameKey);
      prepared.push({
        floorId: floor._id,
        spaceTypeId,
        name,
        description,
        status: "active",
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });
    });

    if (errors.length) {
      return res.status(400).json({
        message: "No spaces were created. Correct the listed entries and try again.",
        errors,
      });
    }

    facility.spaces.push(...prepared);
    facility.updatedBy = req.user._id;

    const createdSpaces = facility.spaces.slice(-prepared.length).map((space) => {
      const type = facility.spaceTypes.id(space.spaceTypeId);

      return {
        id: space._id.toString(),
        floorId: space.floorId.toString(),
        spaceTypeId: space.spaceTypeId.toString(),
        spaceTypeName: type ? type.name : "",
        name: space.name,
        description: space.description,
        status: space.status,
      };
    });

    await saveFacilityMutation(facility, req.user, {
      action: "spaces_added",
      targetType: "location_catalogue",
      targetId: floor._id.toString(),
      targetName: floor.name,
      changes: [{
        field: "spacesAdded",
        before: null,
        after: {
          count: createdSpaces.length,
          names: createdSpaces.slice(0, 10).map((space) => space.name),
          truncated: createdSpaces.length > 10,
        },
      }],
    });

    return res.status(201).json({
      message: createdSpaces.length === 1
        ? "Space added successfully."
        : createdSpaces.length + " spaces added successfully.",
      createdCount: createdSpaces.length,
      spaces: createdSpaces,
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to add spaces.");
  }
});

// Edit a space or move it to another active floor.
router.patch("/spaces/:spaceId", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.spaceId)) {
      return res.status(400).json({ message: "Invalid space ID." });
    }

    const body = req.body || {};
    const allowed = ["name", "floorId", "spaceTypeId", "description"];
    const unknown = Object.keys(body).filter((field) => !allowed.includes(field));

    if (unknown.length) {
      return res.status(400).json({
        message: "Unsupported space fields were provided.",
        details: unknown,
      });
    }

    if (!Object.keys(body).length) {
      return res.status(400).json({
        message: "Provide at least one space field to update.",
      });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const space = facility.spaces.id(req.params.spaceId);

    if (!space || space.status !== "active") {
      return res.status(404).json({ message: "Active space not found." });
    }

    let nextName = space.name;
    let nextFloorId = space.floorId;
    let nextSpaceTypeId = space.spaceTypeId;
    let nextDescription = space.description || "";

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      if (typeof body.name !== "string") {
        return res.status(400).json({ message: "Space name must be text." });
      }

      nextName = displayName(body.name);

      if (!nextName || nextName.length > 120) {
        return res.status(400).json({
          message: "Space name is required and must not exceed 120 characters.",
        });
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "floorId")) {
      if (!validId(body.floorId) || !findActiveFloor(facility, body.floorId)) {
        return res.status(400).json({
          message: "Select an active floor in this facility.",
        });
      }
      nextFloorId = body.floorId;
    }

    if (Object.prototype.hasOwnProperty.call(body, "spaceTypeId")) {
      if (!validId(body.spaceTypeId) || !findActiveSpaceType(facility, body.spaceTypeId)) {
        return res.status(400).json({
          message: "Select an active space type in this facility.",
        });
      }
      nextSpaceTypeId = body.spaceTypeId;
    }

    if (Object.prototype.hasOwnProperty.call(body, "description")) {
      if (typeof body.description !== "string") {
        return res.status(400).json({
          message: "Space description must be text.",
        });
      }
      nextDescription = displayName(body.description);

      if (nextDescription.length > 500) {
        return res.status(400).json({
          message: "Space description cannot exceed 500 characters.",
        });
      }
    }

    const nextFloor = facility.floors.id(nextFloorId);

    const duplicate = facility.spaces.some((candidate) =>
      candidate.status === "active" &&
      candidate._id.toString() !== space._id.toString() &&
      candidate.floorId.toString() === nextFloor._id.toString() &&
      normalizeName(candidate.name) === normalizeName(nextName)
    );

    if (duplicate) {
      return res.status(409).json({
        message: "An active space with this name already exists on the selected floor.",
      });
    }

    const previousSpace = {
      name: space.name,
      floorId: space.floorId.toString(),
      spaceTypeId: space.spaceTypeId.toString(),
      description: space.description || "",
    };

    space.name = nextName;
    space.floorId = nextFloor._id;
    space.spaceTypeId = nextSpaceTypeId;
    space.description = nextDescription;
    space.updatedBy = req.user._id;
    facility.updatedBy = req.user._id;

    const nextSpace = {
      name: space.name,
      floorId: space.floorId.toString(),
      spaceTypeId: space.spaceTypeId.toString(),
      description: space.description || "",
    };

    if (JSON.stringify(previousSpace) === JSON.stringify(nextSpace)) {
      const type = facility.spaceTypes.id(space.spaceTypeId);
      return res.json({
        message: "Space is already up to date.",
        space: {
          id: space._id.toString(),
          floorId: space.floorId.toString(),
          spaceTypeId: space.spaceTypeId.toString(),
          spaceTypeName: type ? type.name : "",
          name: space.name,
          description: space.description,
          status: space.status,
        },
      });
    }

    await saveFacilityMutation(facility, req.user, {
      action: "space_updated",
      targetType: "space",
      targetId: space._id.toString(),
      targetName: space.name,
      changes: Object.keys(previousSpace)
        .filter((field) => previousSpace[field] !== nextSpace[field])
        .map((field) => ({
          field,
          before: previousSpace[field],
          after: nextSpace[field],
        })),
    });

    const type = facility.spaceTypes.id(space.spaceTypeId);

    return res.json({
      message: "Space updated successfully.",
      space: {
        id: space._id.toString(),
        floorId: space.floorId.toString(),
        spaceTypeId: space.spaceTypeId.toString(),
        spaceTypeName: type ? type.name : "",
        name: space.name,
        description: space.description,
        status: space.status,
      },
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to update the space.");
  }
});

// Archive a space without removing historical ticket references.
router.post("/spaces/:spaceId/archive", MANAGER_ONLY, async (req, res) => {
  try {
    if (!validId(req.params.spaceId)) {
      return res.status(400).json({ message: "Invalid space ID." });
    }

    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({ message: "Facility not found." });
    }

    const space = facility.spaces.id(req.params.spaceId);

    if (!space || space.status !== "active") {
      return res.status(404).json({ message: "Active space not found." });
    }

    const activeSpaceCount = facility.spaces.filter(
      (item) => item.status === "active",
    ).length;

    if (facility.setupStatus === "complete" && activeSpaceCount <= 1) {
      return res.status(409).json({
        message: "A completed facility must retain at least one active space.",
      });
    }

    const previousSpaceStatus = space.status;
    space.status = "archived";
    space.archivedAt = new Date();
    space.updatedBy = req.user._id;
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "space_archived",
      targetType: "space",
      targetId: space._id.toString(),
      targetName: space.name,
      changes: [{ field: "status", before: previousSpaceStatus, after: space.status }],
    });

    return res.json({
      message: "Space archived. Historical ticket references remain unchanged.",
      spaceId: space._id.toString(),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to archive the space.");
  }
});

// The initial Manager cannot enter the workspace until the facility has a floor and space.
router.patch("/setup/complete", MANAGER_ONLY, async (req, res) => {
  try {
    const facility = await loadFacility();

    if (!facility) {
      return res.status(404).json({
        message: "Register the facility before completing setup.",
      });
    }

    if (facility.setupStatus === "complete") {
      return res.json({
        message: "Facility setup is already complete.",
        facility: serializeFacility(facility, true),
      });
    }

    const activeFloors = facility.floors.filter((floor) => floor.status === "active");
    const activeSpaces = facility.spaces.filter((space) => space.status === "active");

    if (!activeFloors.length) {
      return res.status(409).json({
        message: "Add at least one active floor before completing facility setup.",
      });
    }

    if (!activeSpaces.length) {
      return res.status(409).json({
        message: "Add at least one active space before completing facility setup.",
      });
    }

    const previousSetupStatus = facility.setupStatus;
    facility.setupStatus = "complete";
    facility.setupCompletedAt = new Date();
    facility.updatedBy = req.user._id;
    await saveFacilityMutation(facility, req.user, {
      action: "setup_completed",
      targetType: "facility",
      targetId: facility._id.toString(),
      targetName: facility.name,
      changes: [{
        field: "setupStatus",
        before: previousSetupStatus,
        after: facility.setupStatus,
      }],
    });

    return res.json({
      message: "Facility setup completed successfully.",
      facility: serializeFacility(facility, true),
    });
  } catch (error) {
    return sendModelError(res, error, "Unable to complete facility setup.");
  }
});

module.exports = router;
