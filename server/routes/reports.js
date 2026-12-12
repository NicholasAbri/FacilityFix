const express = require("express");

const Ticket = require("../models/Ticket");
const TicketEvent = require("../models/TicketEvent");
const { requireAuth } = require("../middleware/auth");
const {
  buildLocationReport,
  buildRepairerWorkload,
  buildTicketQuery,
  buildTrends,
  createCsv,
  parseReportFilters,
  serializeTicket,
  ticketIdsForRepairerConditions,
} = require("../services/reports");

const router = express.Router();
const MAX_REPORT_TICKETS = 5000;

async function getTicketsForRepairer(repairerId) {
  const [currentIds, historicalIds] = await Promise.all([
    Ticket.distinct("_id", { assignedRepairer: repairerId }),
    TicketEvent.distinct("ticket", ticketIdsForRepairerConditions(repairerId)),
  ]);

  return [...new Map(
    [...currentIds, ...historicalIds].map((id) => [id.toString(), id]),
  ).values()];
}

async function buildReport(req) {
  const filters = parseReportFilters(req.query);

  if (
    req.user.role !== "manager" &&
    (filters.reporterId || filters.repairerId)
  ) {
    const error = new Error("You cannot filter reports by another account.");
    error.status = 403;
    throw error;
  }

  if (
    req.user.role !== "manager" &&
    filters.category !== "ticket-history"
  ) {
    const error = new Error("This report category is only available to the Facility Manager.");
    error.status = 403;
    throw error;
  }

  let scopedTicketIds = null;

  if (req.user.role === "repairer") {
    scopedTicketIds = await getTicketsForRepairer(req.user._id);
  } else if (req.user.role === "manager" && filters.repairerId) {
    scopedTicketIds = await getTicketsForRepairer(filters.repairerId);
  }

  const ticketQuery = buildTicketQuery(
    req.user.role,
    req.user._id,
    filters,
    scopedTicketIds,
  );

  const [total, tickets] = await Promise.all([
    Ticket.countDocuments(ticketQuery),
    Ticket.find(ticketQuery)
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_REPORT_TICKETS)
      .populate("reporter", "name")
      .populate(
        "assignedRepairer",
        req.user.role === "repairer" ? "_id" : "name",
      )
      .lean(),
  ]);

  const ticketIds = tickets.map((ticket) => ticket._id);
  const events = ticketIds.length
    ? await TicketEvent.find({ ticket: { $in: ticketIds } })
        .sort({ occurredAt: 1, _id: 1 })
        .lean()
    : [];

  const eventsByTicket = new Map();
  for (const event of events) {
    const key = event.ticket.toString();
    if (!eventsByTicket.has(key)) eventsByTicket.set(key, []);
    eventsByTicket.get(key).push(event);
  }

  const reportTickets = tickets.map((ticket) =>
    serializeTicket(
      ticket,
      req.user.role,
      req.user._id,
      eventsByTicket.get(ticket._id.toString()) || [],
    ),
  );

  let data = reportTickets;

  if (filters.category === "maintenance-trends") {
    data = buildTrends(tickets);
  } else if (filters.category === "repairer-workload") {
    if (req.user.role !== "manager") {
      const error = new Error("Repairer workload reports are only available to the Facility Manager.");
      error.status = 403;
      throw error;
    }
    data = buildRepairerWorkload(tickets, events);
    if (filters.repairerId) {
      data = data.filter(
        (row) => row.repairerId === filters.repairerId.toString(),
      );
    }
  } else if (filters.category === "location-reports") {
    if (req.user.role !== "manager") {
      const error = new Error("Location reports are only available to the Facility Manager.");
      error.status = 403;
      throw error;
    }
    data = buildLocationReport(tickets);
  }

  return {
    category: filters.category,
    generatedAt: new Date(),
    filters: {
      from: req.query.from || "",
      to: req.query.to || "",
      status: filters.status || "",
      urgency: filters.urgency || "",
      priority: filters.priority || "",
      floorId: filters.floorId?.toString() || "",
      spaceId: filters.spaceId?.toString() || "",
      reporterId: filters.reporterId?.toString() || "",
      repairerId: filters.repairerId?.toString() || "",
    },
    total,
    returned: tickets.length,
    truncated: total > tickets.length,
    tickets: reportTickets,
    data,
  };
}

router.get("/", requireAuth, async (req, res) => {
  try {
    const report = await buildReport(req);
    return res.json(report);
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) {
      console.error("Report generation failed:", error.message);
    }
    return res.status(status).json({
      message: error.message || "Unable to generate this report.",
    });
  }
});

router.get("/export.csv", requireAuth, async (req, res) => {
  try {
    const report = await buildReport(req);
    const csv = createCsv(report);
    const filename = `facilityfix-${report.category}-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    return res.send("\uFEFF" + csv);
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) {
      console.error("Report CSV export failed:", error.message);
    }
    return res.status(status).json({
      message: error.message || "Unable to export this report.",
    });
  }
});

module.exports = router;
