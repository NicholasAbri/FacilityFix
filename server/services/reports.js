const mongoose = require("mongoose");

const validStatuses = ["Submitted", "In Progress", "Work Completed", "Resolved", "Rejected", "Cancelled"];
const urgencyAliases = {
  "Not urgent": ["Not urgent", "Routine"],
  "Needs attention soon": ["Needs attention soon"],
  Urgent: ["Urgent", "Urgent or safety concern"],
};
const validUrgencies = Object.keys(urgencyAliases);

function normalizeUrgency(value) {
  if (value === "Routine") return "Not urgent";
  if (value === "Urgent or safety concern") return "Urgent";
  return value || "";
}
const validCategories = [
  "ticket-history",
  "maintenance-trends",
  "repairer-workload",
  "location-reports",
];

function parseDate(value, endOfDay = false) {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Enter a valid report date.");
  }

  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date.setUTCHours(23, 59, 59, 999);
  }

  return date;
}

function parseReportFilters(query = {}) {
  const category = query.category || "ticket-history";
  if (!validCategories.includes(category)) {
    throw new Error("Choose a valid report category.");
  }

  const filters = { category };
  const from = parseDate(query.from);
  const to = parseDate(query.to, true);

  if (from && to && from > to) {
    throw new Error("The start date must be on or before the end date.");
  }

  if (from || to) {
    filters.createdAt = {};
    if (from) filters.createdAt.$gte = from;
    if (to) filters.createdAt.$lte = to;
  }

  if (query.status) {
    if (!validStatuses.includes(query.status)) {
      throw new Error("Choose a valid ticket status.");
    }
    filters.status = query.status;
  }

  if (query.urgency) {
    if (!validUrgencies.includes(query.urgency)) {
      throw new Error("Choose a valid urgency.");
    }
    filters.urgency = query.urgency;
  }

  for (const field of ["floorId", "spaceId", "reporterId", "repairerId"]) {
    if (!query[field]) continue;
    if (!mongoose.Types.ObjectId.isValid(query[field])) {
      throw new Error("One of the selected report filters is invalid.");
    }
    filters[field] = new mongoose.Types.ObjectId(query[field]);
  }

  return filters;
}

function buildTicketQuery(role, userId, filters, scopedTicketIds) {
  const query = {};

  if (filters.createdAt) query.createdAt = filters.createdAt;
  if (filters.status) query.status = filters.status;
  if (filters.urgency) {
    query.urgency = { $in: urgencyAliases[filters.urgency] };
  }
  if (filters.floorId) query.floorId = filters.floorId;
  if (filters.spaceId) query.spaceId = filters.spaceId;

  if (role === "reporter") {
    query.reporter = userId;
  } else if (role === "repairer") {
    // An empty scope must return no tickets, never an unfiltered ticket list.
    query._id = { $in: scopedTicketIds || [] };
  } else if (role === "manager") {
    if (filters.reporterId) query.reporter = filters.reporterId;
    if (filters.repairerId) query._id = { $in: scopedTicketIds || [] };
  }

  return query;
}

function ticketIdsForRepairerConditions(repairerId) {
  return {
    eventType: { $in: ["assignment_changed", "assignment_cancelled"] },
    $or: [
      { "newValue.repairerId": repairerId },
      { "previousValue.repairerId": repairerId },
    ],
  };
}

function serializeTicket(ticket, role, userId, events = []) {
  const assignedRepairerId = ticket.assignedRepairer?._id || ticket.assignedRepairer;
  const canSeeCurrentAssignee =
    role !== "repairer" ||
    (assignedRepairerId &&
      assignedRepairerId.toString() === userId.toString());

  const visibleEvents = role === "repairer"
    ? events.filter((event) => {
        const actorMatches = event.actor?.toString() === userId.toString();
        const previousMatches =
          event.previousValue?.repairerId?.toString() === userId.toString();
        const nextMatches =
          event.newValue?.repairerId?.toString() === userId.toString();
        return actorMatches || previousMatches || nextMatches;
      })
    : events;

  return {
    id: ticket._id,
    ticketNumber: ticket.ticketNumber,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    status: ticket.status,
    urgency: normalizeUrgency(ticket.urgency),
    description: ticket.description,
    location: ticket.locationSnapshot?.displayText || ticket.location,
    floor: ticket.locationSnapshot?.floorName || "",
    spaceType: ticket.locationSnapshot?.spaceTypeName || "",
    space: ticket.locationSnapshot?.spaceName || "",
    reporterName: ticket.reporter?.name || "",
    assignedRepairerName: canSeeCurrentAssignee
      ? ticket.assignedRepairer?.name || ""
      : "",
    resolvedAt: ticket.resolvedAt || null,
    history: visibleEvents.map((event) => ({
      eventType: event.eventType,
      actorName: event.actorName,
      actorRole: event.actorRole,
      previousValue: event.previousValue,
      newValue: event.newValue,
      occurredAt: event.occurredAt,
    })),
  };
}

function buildTrends(tickets) {
  const months = new Map();
  const byStatus = new Map();
  const byUrgency = new Map();

  for (const ticket of tickets) {
    const month = new Date(ticket.createdAt).toISOString().slice(0, 7);
    months.set(month, (months.get(month) || 0) + 1);
    byStatus.set(ticket.status, (byStatus.get(ticket.status) || 0) + 1);
    const urgency = normalizeUrgency(ticket.urgency);
    if (urgency) byUrgency.set(urgency, (byUrgency.get(urgency) || 0) + 1);
  }

  return {
    monthly: [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, count]) => ({ month, count })),
    byStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
    byUrgency: ["Not urgent", "Needs attention soon", "Urgent"]
      .filter((urgency) => byUrgency.has(urgency))
      .map((urgency) => ({ urgency, count: byUrgency.get(urgency) })),
  };
}

function buildLocationReport(tickets) {
  const locations = new Map();

  for (const ticket of tickets) {
    const snapshot = ticket.locationSnapshot || {};
    const label = snapshot.displayText || ticket.location || "Location not recorded";
    const current = locations.get(label) || {
      location: label,
      floor: snapshot.floorName || "",
      spaceType: snapshot.spaceTypeName || "",
      space: snapshot.spaceName || "",
      tickets: 0,
      unresolved: 0,
    };

    current.tickets += 1;
    if (["Submitted", "In Progress", "Work Completed"].includes(ticket.status)) current.unresolved += 1;
    locations.set(label, current);
  }

  return [...locations.values()].sort((a, b) => b.tickets - a.tickets);
}

function buildRepairerWorkload(tickets, events) {
  const workload = new Map();

  function entry(id, name) {
    if (!id) return null;
    const key = id.toString();
    if (!workload.has(key)) {
      workload.set(key, {
        repairerId: key,
        repairerName: name || "Former Repairer",
        assignedTicketIds: new Set(),
        reassignedAwayTicketIds: new Set(),
        completedTicketIds: new Set(),
        assignmentCancelledTicketIds: new Set(),
        currentlyAssigned: 0,
      });
    }
    const item = workload.get(key);
    if (name) item.repairerName = name;
    return item;
  }

  for (const event of events) {
    if (event.eventType === "assignment_changed") {
      const previous = event.previousValue || {};
      const next = event.newValue || {};
      const previousEntry = entry(previous.repairerId, previous.repairerName);
      const nextEntry = entry(next.repairerId, next.repairerName);
      if (previousEntry && previous.repairerId?.toString() !== next.repairerId?.toString()) {
        previousEntry.reassignedAwayTicketIds.add(event.ticket.toString());
        previousEntry.assignedTicketIds.add(event.ticket.toString());
      }
      if (nextEntry) nextEntry.assignedTicketIds.add(event.ticket.toString());
    }

    if (event.eventType === "assignment_cancelled") {
      const previous = event.previousValue || {};
      const previousEntry = entry(previous.repairerId, previous.repairerName);
      if (previousEntry) {
        previousEntry.assignmentCancelledTicketIds.add(event.ticket.toString());
        previousEntry.assignedTicketIds.add(event.ticket.toString());
      }
    }

    if (
      event.eventType === "status_changed" &&
      event.actorRole === "repairer" &&
      (event.newValue === "Work Completed" || event.newValue?.status === "Work Completed")
    ) {
      const actorEntry = entry(event.actor, event.actorName);
      if (actorEntry) actorEntry.completedTicketIds.add(event.ticket.toString());
    }
  }

  for (const ticket of tickets) {
    const repairer = ticket.assignedRepairer;
    if (!repairer) continue;
    const item = entry(repairer._id || repairer, repairer.name);
    if (item) {
      if (["Submitted", "In Progress", "Work Completed"].includes(ticket.status)) item.currentlyAssigned += 1;
      item.assignedTicketIds.add(ticket._id.toString());
    }
  }

  return [...workload.values()]
    .map((item) => ({
      repairerId: item.repairerId,
      repairerName: item.repairerName,
      ticketsAssigned: item.assignedTicketIds.size,
      currentlyAssigned: item.currentlyAssigned,
      reassignedAway: item.reassignedAwayTicketIds.size,
      assignmentsCancelled: item.assignmentCancelledTicketIds.size,
      completedByRepairer: item.completedTicketIds.size,
    }))
    .sort((a, b) => b.ticketsAssigned - a.ticketsAssigned);
}

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function rowsForCsv(report) {
  if (report.category === "ticket-history") {
    return report.tickets.map((ticket) => ({
      ticketNumber: ticket.ticketNumber,
      createdAt: ticket.createdAt,
      status: ticket.status,
      urgency: normalizeUrgency(ticket.urgency),
      location: ticket.location,
      floor: ticket.floor,
      spaceType: ticket.spaceType,
      space: ticket.space,
      reporterName: ticket.reporterName,
      assignedRepairerName: ticket.assignedRepairerName,
      recordedActivity: JSON.stringify((ticket.history || []).map((event) => ({
        eventType: event.eventType,
        actorName: event.actorName,
        actorRole: event.actorRole,
        previousValue: event.previousValue,
        newValue: event.newValue,
        occurredAt: event.occurredAt,
      }))),
    }));
  }

  if (report.category === "maintenance-trends") {
    return [
      ...(report.data.monthly || []).map((row) => ({
        section: "Monthly submissions",
        periodOrValue: row.month,
        tickets: row.count,
      })),
      ...(report.data.byStatus || []).map((row) => ({
        section: "Current status",
        periodOrValue: row.status,
        tickets: row.count,
      })),
      ...(report.data.byUrgency || []).map((row) => ({
        section: "Urgency",
        periodOrValue: row.urgency,
        tickets: row.count,
      })),
    ];
  }

  return report.data;
}

function createCsv(report) {
  const rows = rowsForCsv(report);
  const metadata = [
    ["Report", report.category],
    ["Generated at", (report.generatedAt || new Date()).toISOString()],
    ["From", report.filters?.from || "All available dates"],
    ["To", report.filters?.to || "All available dates"],
    ["Matching tickets", report.total ?? report.tickets?.length ?? 0],
  ];
  const metadataLines = metadata.map((row) => row.map(csvCell).join(","));
  if (!rows.length) {
    return [...metadataLines, "", csvCell("No report records")].join("\r\n");
  }
  const headers = Object.keys(rows[0]);
  return [
    ...metadataLines,
    "",
    headers.map(csvCell).join(","),
    ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(",")),
  ].join("\r\n");
}

module.exports = {
  buildLocationReport,
  buildRepairerWorkload,
  buildTicketQuery,
  buildTrends,
  createCsv,
  parseReportFilters,
  rowsForCsv,
  serializeTicket,
  ticketIdsForRepairerConditions,
};
