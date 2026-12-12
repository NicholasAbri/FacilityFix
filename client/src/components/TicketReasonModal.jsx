import { useEffect, useId, useState } from "react";

function TicketReasonModal({
  open,
  ticketNumber,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  isLoading = false,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) setReason("");
  }, [open, ticketNumber]);

  useEffect(() => {
    if (!open) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape" && !isLoading) onCancel?.();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, isLoading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="app-confirmation-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isLoading) onCancel?.();
      }}
    >
      <section
        className="app-confirmation-modal ticket-reason-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className="app-confirmation-icon danger" aria-hidden="true">!</div>
        <p className="ticket-reason-reference">{ticketNumber}</p>
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{description}</p>

        <label htmlFor="ticket-decision-reason">Reason (required)</label>
        <textarea
          id="ticket-decision-reason"
          className="ticket-reason-input"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Explain why this action is necessary..."
          rows={4}
          maxLength={1000}
          required
          autoFocus
          disabled={isLoading}
        />
        <small className="ticket-reason-counter">{reason.trim().length}/1000</small>

        <div className="app-confirmation-actions">
          <button
            type="button"
            className="app-confirmation-cancel"
            onClick={onCancel}
            disabled={isLoading}
          >
            Go Back
          </button>
          <button
            type="button"
            className="app-confirmation-confirm danger"
            onClick={() => onConfirm?.(reason)}
            disabled={isLoading || !reason.trim()}
          >
            {isLoading ? "Please wait..." : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

export default TicketReasonModal;
