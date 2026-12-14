const WORKFLOW_STEPS = [
  { key: "submitted", label: "Submitted", description: "Your maintenance request was received." },
  { key: "assigned", label: "Repairer assigned", description: "A Repairer has been assigned to your request." },
  { key: "inProgress", label: "In progress", description: "The Repairer is working on the issue." },
  { key: "workCompleted", label: "Work completed", description: "The Repairer has completed the work. The Manager will review it." },
  { key: "resolved", label: "Resolved", description: "The Facility Manager confirmed that the issue is resolved." },
];

function serializeReporterTicketProgress(ticket, events = []) {
  const orderedEvents = [...events].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime(),
  );

  const findEvent = (predicate) => orderedEvents.find(predicate) || null;
  const statusEvent = (status) => findEvent(
    (event) => event.eventType === "status_changed" && event.newValue === status,
  );

  const submittedEvent = findEvent((event) => event.eventType === "ticket_created");
  const assignedEvent = findEvent((event) => event.eventType === "assignment_changed");
  const inProgressEvent = statusEvent("In Progress");
  const workCompletedEvent = statusEvent("Work Completed");
  const resolvedEvent = statusEvent("Resolved");
  const closureEvent = findEvent((event) =>
    ["ticket_cancelled", "ticket_rejected", "work_stopped"].includes(event.eventType),
  );

  const closureStatus = closureEvent?.newValue?.status || ticket.status;
  const effectiveStatus = ["Rejected", "Cancelled"].includes(ticket.status)
    ? (closureEvent?.previousValue?.status || "Submitted")
    : ticket.status;

  const statusIndex = {
    Submitted: 0,
    "In Progress": 2,
    "Work Completed": 3,
    Resolved: 4,
  }[effectiveStatus] ?? 0;

  const hasAssignment = Boolean(assignedEvent || ticket.hasBeenAssigned);
  const currentStep = effectiveStatus === "Submitted" && hasAssignment
    ? 1
    : statusIndex;

  const eventDate = (event) => event?.occurredAt || null;
  const steps = WORKFLOW_STEPS.map((step, index) => {
    const timestampByKey = {
      submitted: eventDate(submittedEvent) || ticket.createdAt || null,
      assigned: eventDate(assignedEvent),
      inProgress: eventDate(inProgressEvent),
      workCompleted: eventDate(workCompletedEvent),
      resolved: eventDate(resolvedEvent) || (ticket.status === "Resolved" ? ticket.resolvedAt : null),
    };

    return {
      ...step,
      completed: ticket.status === "Resolved"
        ? true
        : ["Rejected", "Cancelled"].includes(ticket.status)
          ? index <= currentStep
          : index < currentStep,
      current: !["Rejected", "Cancelled", "Resolved"].includes(ticket.status) && index === currentStep,
      occurredAt: timestampByKey[step.key],
    };
  });

  const terminalEvent = closureEvent || ["Rejected", "Cancelled"].includes(ticket.status)
    ? {
        status: closureStatus,
        label: closureStatus === "Rejected" ? "Ticket rejected" : "Ticket cancelled",
        reason: typeof closureEvent?.newValue?.reason === "string"
          ? closureEvent.newValue.reason
          : (ticket.closureReason || ""),
        occurredAt: closureEvent?.occurredAt || ticket.closedAt || null,
      }
    : null;

  return {
    ticket: {
      id: ticket._id?.toString?.() || String(ticket._id || ""),
      ticketNumber: ticket.ticketNumber || "",
      location: ticket.location || "",
      description: ticket.description || "",
      urgency: ticket.urgency || "Not urgent",
      status: ticket.status || "Submitted",
      createdAt: ticket.createdAt || null,
    },
    steps,
    terminalEvent,
  };
}

module.exports = { serializeReporterTicketProgress };
