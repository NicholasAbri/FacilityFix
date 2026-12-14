const PROGRESS_LABELS = ["Submitted", "Assigned", "In progress", "Completed", "Resolved"];

function getCurrentStep(status, hasBeenAssigned) {
  if (status === "Submitted") return hasBeenAssigned ? 1 : 0;
  return {
    "In Progress": 2,
    "Work Completed": 3,
    Resolved: 4,
  }[status] ?? 0;
}

function formatProgressDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function TicketProgressBar({ status, hasBeenAssigned }) {
  if (["Rejected", "Cancelled"].includes(status)) {
    return (
      <div className={`ticket-progress-terminal ticket-progress-terminal--${status.toLowerCase()}`}>
        <span aria-hidden="true">{status === "Rejected" ? "!" : "×"}</span>
        <strong>{status === "Rejected" ? "Request rejected" : "Ticket cancelled"}</strong>
      </div>
    );
  }

  const currentStep = getCurrentStep(status, hasBeenAssigned);

  return (
    <div className="ticket-progress-bar" aria-label={`Ticket progress: ${status}`}>
      {PROGRESS_LABELS.map((label, index) => {
        const completed = index < currentStep || status === "Resolved";
        const current = index === currentStep && status !== "Resolved";

        return (
          <div
            className={`ticket-progress-bar-step${completed ? " is-complete" : ""}${current ? " is-current" : ""}`}
            key={label}
          >
            <span className="ticket-progress-bar-marker" aria-hidden="true">
              {completed ? "✓" : index + 1}
            </span>
            <span className="ticket-progress-bar-label">{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TicketProgressTimeline({ steps, terminalEvent }) {
  return (
    <div className="ticket-progress-timeline">
      <ol className="ticket-progress-timeline-list">
        {steps.map((step, index) => (
          <li
            className={[
              "ticket-progress-timeline-item",
              step.completed ? "is-complete" : "",
              step.current ? "is-current" : "",
            ].filter(Boolean).join(" ")}
            key={step.key}
          >
            <span className="ticket-progress-timeline-marker" aria-hidden="true">
              {step.completed ? "✓" : index + 1}
            </span>
            <div className="ticket-progress-timeline-copy">
              <div className="ticket-progress-timeline-heading">
                <strong>{step.label}</strong>
                {step.current && <span className="ticket-progress-current-label">Current stage</span>}
              </div>
              <p>{step.description}</p>
              {step.occurredAt ? (
                <time dateTime={new Date(step.occurredAt).toISOString()}>
                  {formatProgressDate(step.occurredAt)}
                </time>
              ) : step.completed ? (
                <small>Historical timestamp unavailable</small>
              ) : (
                <small>Not reached yet</small>
              )}
            </div>
          </li>
        ))}
      </ol>

      {terminalEvent && (
        <section className={`ticket-progress-closure ticket-progress-closure--${terminalEvent.status.toLowerCase()}`}>
          <div className="ticket-progress-closure-icon" aria-hidden="true">
            {terminalEvent.status === "Rejected" ? "!" : "×"}
          </div>
          <div>
            <strong>{terminalEvent.label}</strong>
            <p>
              {terminalEvent.reason || "This ticket's workflow has ended."}
            </p>
            {terminalEvent.occurredAt && (
              <time dateTime={new Date(terminalEvent.occurredAt).toISOString()}>
                {formatProgressDate(terminalEvent.occurredAt)}
              </time>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default TicketProgressBar;
