import { API_URLS } from "../config/api";
import { useCallback, useEffect, useState } from "react";

const API_URL = API_URLS.tickets;

const NEXT_STATUS = {
  Submitted: "In Progress",
  "In Progress": "Work Completed",
  "Work Completed": "Resolved",
  Resolved: null,
};

function displayUrgency(urgency) {
  const labels = {
    Routine: "Not urgent",
    "Urgent or safety concern": "Urgent",
  };

  return labels[urgency] || urgency;
}

function editableUrgency(urgency) {
  const labels = {
    Routine: "Not urgent",
    "Urgent or safety concern": "Urgent",
  };

  const value = labels[urgency] || urgency;

  return ["Not urgent", "Needs attention soon", "Urgent"].includes(value)
    ? value
    : "Not urgent";
}

function statusColors(status) {
  const styles = {
    Submitted: { background: "#eff6ff", color: "#1d4ed8" },
    "In Progress": { background: "#fff7ed", color: "#c2410c" },
    "Work Completed": { background: "#f0fdf4", color: "#15803d" },
    Resolved: { background: "#ecfdf5", color: "#047857" },
  };

  return styles[status] || { background: "#f1f5f9", color: "#475569" };
}

function TicketsPage({ token, title = "Tickets Dashboard" }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [editingTicket, setEditingTicket] = useState(null);
  const [editForm, setEditForm] = useState({
    location: "",
    description: "",
    urgency: "Not urgent",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [previewImage, setPreviewImage] = useState(null);
  const [updatingTicketId, setUpdatingTicketId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");

  const isManagerView = title === "All Maintenance Tickets";

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(API_URL, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not load tickets.");
      }

      const loadedTickets = Array.isArray(data) ? data : [];

      setTickets(loadedTickets);

      // Close an editor if the ticket has since been assigned
      // or its status has changed.
      setEditingTicket((currentEditingTicket) => {
        if (!currentEditingTicket) return null;

        const updatedTicket = loadedTickets.find(
          (ticket) => ticket._id === currentEditingTicket._id,
        );

        if (
          !updatedTicket ||
          updatedTicket.assignedRepairer ||
          updatedTicket.status !== "Submitted"
        ) {
          return null;
        }

        return updatedTicket;
      });
    } catch (err) {
      setError(err.message || "Could not connect to FacilityFix.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  // Open the selected ticket photo.
  function handleOpenImage(ticket) {
    if (!ticket.photoUrl) return;

    setPreviewImage({
      photoUrl: ticket.photoUrl,
      ticketNumber: ticket.ticketNumber,
    });
  }

  // Close the photo preview.
  function handleCloseImage() {
    setPreviewImage(null);
  }

  // Allow users to close the preview using Escape.
  useEffect(() => {
    if (!previewImage) return;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setPreviewImage(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewImage]);

  function handleStartEdit(ticket) {
    // Reporters can only edit unassigned Submitted tickets.
    if (ticket.status !== "Submitted" || ticket.assignedRepairer) {
      setError(
        "This ticket can no longer be edited because it has been assigned or its status has changed.",
      );
      return;
    }

    setEditingTicket(ticket);

    setEditForm({
      location: ticket.location || "",
      description: ticket.description || "",
      urgency: editableUrgency(ticket.urgency),
    });

    setError("");
    setSuccess("");
  }

  function handleEditChange(event) {
    setEditForm({
      ...editForm,
      [event.target.name]: event.target.value,
    });
  }

  function handleCancelEdit() {
    setEditingTicket(null);
    setError("");
  }

  // Manager advances a ticket to its next status.
  async function handleAdvanceStatus(ticket) {
    const targetStatus = NEXT_STATUS[ticket.status];

    if (!targetStatus) return;

    if (ticket.status === "Submitted" && !ticket.assignedRepairer) {
      setError("Assign this ticket to a repairer before starting work.");
      return;
    }

    setUpdatingTicketId(ticket._id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/${ticket._id}/manage`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: targetStatus,
        }),
      });

      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not update ticket status.");
      }

      setSuccess(
        `${ticket.ticketNumber} successfully moved to ${targetStatus}.`,
      );

      await loadTickets();
    } catch (err) {
      setError(err.message || "Could not update ticket status.");
    } finally {
      setUpdatingTicketId(null);
    }
  }

  // Save reporter ticket edits.
  async function handleSaveEdit(event) {
    event.preventDefault();

    if (!editingTicket) return;

    // Extra client-side protection.
    if (
      editingTicket.assignedRepairer ||
      editingTicket.status !== "Submitted"
    ) {
      setEditingTicket(null);
      setError(
        "This ticket can no longer be edited because it has been assigned or its status has changed.",
      );
      return;
    }

    setSavingEdit(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/${editingTicket._id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editForm),
      });

      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not update ticket.");
      }

      setEditingTicket(null);
      setSuccess(`${data.ticket.ticketNumber} was updated successfully.`);

      await loadTickets();
    } catch (err) {
      setError(err.message || "Could not update ticket.");
    } finally {
      setSavingEdit(false);
    }
  }

  // Calculate ticket counts.
  const submittedCount = tickets.filter(
    (ticket) => ticket.status === "Submitted",
  ).length;

  const inProgressCount = tickets.filter(
    (ticket) => ticket.status === "In Progress",
  ).length;

  const completedCount = tickets.filter(
    (ticket) => ticket.status === "Work Completed",
  ).length;

  const resolvedCount = tickets.filter(
    (ticket) => ticket.status === "Resolved",
  ).length;

  // Status filters work for both Manager and Reporter.
  const filters = [
    { value: "All", label: "All", count: tickets.length },
    { value: "Submitted", label: "Submitted", count: submittedCount },
    { value: "In Progress", label: "In Progress", count: inProgressCount },
    {
      value: "Work Completed",
      label: "Work Completed",
      count: completedCount,
    },
    { value: "Resolved", label: "Resolved", count: resolvedCount },
  ];

  const filteredTickets =
    statusFilter === "All"
      ? tickets
      : tickets.filter((ticket) => ticket.status === statusFilter);

  return (
    <section className="dashboard">
      {/* PAGE HEADING */}
      <div className="dashboard-heading">
        <div>
          <h2>{title}</h2>

          <p className="section-description">
            {title === "My Tickets"
              ? "View and track your submitted maintenance reports."
              : "Review and track maintenance reports in your facility."}
          </p>
        </div>

        <button
          type="button"
          className="refresh-button"
          onClick={loadTickets}
          disabled={loading}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {success && (
        <p className="success-message" role="status">
          {success}
        </p>
      )}

      {loading ? (
        <p>Loading tickets...</p>
      ) : (
        <>
          {/* TICKET SUMMARY */}
          <div className="ticket-summary-grid">
            <article className="summary-card total-summary">
              <span>Total tickets</span>
              <strong>{tickets.length}</strong>
            </article>

            <article className="summary-card">
              <span>Submitted</span>
              <strong>{submittedCount}</strong>
            </article>

            <article className="summary-card">
              <span>In progress</span>
              <strong>{inProgressCount}</strong>
            </article>

            <article className="summary-card">
              <span>Work completed</span>
              <strong>{completedCount}</strong>
            </article>

            <article className="summary-card">
              <span>Resolved</span>
              <strong>{resolvedCount}</strong>
            </article>
          </div>

          {/* OVAL STATUS FILTERS */}
          <div
            className="ticket-status-filters"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "9px",
              flexWrap: "wrap",
              margin: "22px 0",
            }}
            aria-label="Filter tickets by status"
          >
            {filters.map((filter) => {
              const selected = statusFilter === filter.value;

              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setStatusFilter(filter.value)}
                  aria-pressed={selected}
                  style={{
                    padding: "9px 16px",
                    borderRadius: "999px",
                    border: selected
                      ? "1px solid #ea580c"
                      : "1px solid #e2e8f0",
                    backgroundColor: selected ? "#ea580c" : "#ffffff",
                    color: selected ? "#ffffff" : "#475569",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  {filter.label}
                  <span
                    style={{
                      marginLeft: "6px",
                      opacity: selected ? 0.9 : 0.7,
                    }}
                  >
                    {filter.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* TICKET LIST */}
          {tickets.length === 0 ? (
            <p className="empty-state">No tickets to display yet.</p>
          ) : filteredTickets.length === 0 ? (
            <div className="empty-state">
              <p>No tickets found under "{statusFilter}".</p>

              <button
                type="button"
                className="refresh-button"
                onClick={() => setStatusFilter("All")}
              >
                View all tickets
              </button>
            </div>
          ) : (
            <div className="ticket-list">
              {filteredTickets.map((ticket) => {
                const nextStatus = NEXT_STATUS[ticket.status];

                const cannotStart =
                  ticket.status === "Submitted" && !ticket.assignedRepairer;

                const canReporterEdit =
                  title === "My Tickets" &&
                  ticket.status === "Submitted" &&
                  !ticket.assignedRepairer;

                return (
                  <article className="ticket-card" key={ticket._id}>
                    {/* TICKET HEADING */}
                    <div className="ticket-heading">
                      <strong>{ticket.ticketNumber}</strong>

                      <span
                        className="status"
                        style={{
                          ...statusColors(ticket.status),
                          padding: "6px 12px",
                          borderRadius: "999px",
                          fontWeight: 700,
                        }}
                      >
                        {ticket.status}
                      </span>
                    </div>

                    <h3>{ticket.location}</h3>

                    <p>{ticket.description}</p>

                    {/* TICKET PHOTO */}
                    {ticket.photoUrl && (
                      <div className="ticket-photo-preview">
                        <button
                          type="button"
                          onClick={() => handleOpenImage(ticket)}
                          aria-label={`View image for ${ticket.ticketNumber}`}
                          title="View full image"
                          style={{
                            display: "block",
                            position: "relative",
                            padding: 0,
                            border: "none",
                            background: "#111827",
                            cursor: "zoom-in",
                            maxWidth: "360px",
                            width: "100%",
                            marginTop: "14px",
                            borderRadius: "12px",
                            overflow: "hidden",
                            textAlign: "left",
                          }}
                        >
                          <img
                            src={ticket.photoUrl}
                            alt={`Maintenance issue for ${ticket.ticketNumber}`}
                            loading="lazy"
                            style={{
                              display: "block",
                              width: "100%",
                              minHeight: "150px",
                              maxHeight: "240px",
                              objectFit: "cover",
                            }}
                          />

                          <span
                            style={{
                              position: "absolute",
                              left: "50%",
                              bottom: "14px",
                              transform: "translateX(-50%)",
                              padding: "10px 18px",
                              borderRadius: "999px",
                              background: "rgba(17, 24, 39, 0.92)",
                              color: "#ffffff",
                              fontSize: "14px",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              pointerEvents: "none",
                            }}
                          >
                            View image
                          </span>
                        </button>
                      </div>
                    )}

                    {/* TICKET DETAILS */}
                    <div className="ticket-details">
                      <span>Urgency: {displayUrgency(ticket.urgency)}</span>

                      <span className="assigned-repairer">
                        Assigned to:{" "}
                        {ticket.assignedRepairer?.name || "Awaiting assignment"}
                      </span>
                    </div>

                    <small>
                      Created: {new Date(ticket.createdAt).toLocaleString()}
                    </small>

                    {/* MANAGER-ONLY ACTION */}
                    {isManagerView && (
                      <div
                        className="ticket-management-actions"
                        style={{
                          marginTop: "16px",
                          paddingTop: "14px",
                          borderTop: "1px solid #e2e8f0",
                        }}
                      >
                        {nextStatus ? (
                          <>
                            {cannotStart && (
                              <p
                                style={{
                                  fontSize: "13px",
                                  color: "#b45309",
                                  marginBottom: "10px",
                                }}
                              >
                                Assign a repairer before starting work.
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() => handleAdvanceStatus(ticket)}
                              disabled={
                                updatingTicketId === ticket._id || cannotStart
                              }
                              style={{
                                display: "block",
                                width: "100%",
                                padding: "12px 16px",
                                border: "none",
                                borderRadius: "9px",
                                backgroundColor: cannotStart
                                  ? "#cbd5e1"
                                  : ticket.status === "Work Completed"
                                    ? "#15803d"
                                    : "#ea580c",
                                color: "#ffffff",
                                fontWeight: 700,
                                fontSize: "14px",
                                cursor: cannotStart ? "not-allowed" : "pointer",
                                opacity:
                                  updatingTicketId === ticket._id ? 0.7 : 1,
                              }}
                            >
                              {updatingTicketId === ticket._id
                                ? "Updating..."
                                : ticket.status === "Submitted"
                                  ? "Start Work →"
                                  : ticket.status === "In Progress"
                                    ? "Mark Work Completed →"
                                    : "Mark as Resolved ✓"}
                            </button>
                          </>
                        ) : (
                          <p
                            style={{
                              margin: 0,
                              padding: "11px",
                              borderRadius: "9px",
                              background: "#ecfdf5",
                              color: "#047857",
                              fontSize: "14px",
                              fontWeight: 700,
                              textAlign: "center",
                            }}
                          >
                            ✓ This ticket is resolved.
                          </p>
                        )}
                      </div>
                    )}

                    {/* REPORTER EDITING */}
                    {canReporterEdit && editingTicket?._id !== ticket._id && (
                      <div className="ticket-actions">
                        <button
                          type="button"
                          className="edit-ticket-button"
                          onClick={() => handleStartEdit(ticket)}
                        >
                          Edit Ticket
                        </button>
                      </div>
                    )}

                    {canReporterEdit && editingTicket?._id === ticket._id && (
                      <form
                        className="ticket-edit-form"
                        onSubmit={handleSaveEdit}
                      >
                        <h3>Edit {ticket.ticketNumber}</h3>

                        <label htmlFor={`edit-location-${ticket._id}`}>
                          Location
                        </label>

                        <input
                          id={`edit-location-${ticket._id}`}
                          name="location"
                          value={editForm.location}
                          onChange={handleEditChange}
                          required
                        />

                        <label htmlFor={`edit-description-${ticket._id}`}>
                          Issue description
                        </label>

                        <textarea
                          id={`edit-description-${ticket._id}`}
                          name="description"
                          value={editForm.description}
                          onChange={handleEditChange}
                          rows={4}
                          required
                        />

                        <label htmlFor={`edit-urgency-${ticket._id}`}>
                          How quickly does this issue need attention?
                        </label>

                        <select
                          id={`edit-urgency-${ticket._id}`}
                          name="urgency"
                          value={editForm.urgency}
                          onChange={handleEditChange}
                        >
                          <option value="Not urgent">Not urgent</option>
                          <option value="Needs attention soon">
                            Needs attention soon
                          </option>
                          <option value="Urgent">Urgent</option>
                        </select>

                        <div className="ticket-edit-actions">
                          <button type="submit" disabled={savingEdit}>
                            {savingEdit ? "Saving..." : "Save Changes"}
                          </button>

                          <button
                            type="button"
                            className="cancel-edit-button"
                            onClick={handleCancelEdit}
                            disabled={savingEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* FULL-SIZE PHOTO PREVIEW */}
      {previewImage && (
        <div
          role="presentation"
          onClick={handleCloseImage}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            backgroundColor: "rgba(0, 0, 0, 0.88)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "20px",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Photo for ${previewImage.ticketNumber}`}
            onClick={(event) => event.stopPropagation()}
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "14px",
              padding: "14px",
              width: "100%",
              maxWidth: "1000px",
              maxHeight: "95vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                width: "100%",
                marginBottom: "12px",
              }}
            >
              <strong>{previewImage.ticketNumber}</strong>

              <button
                type="button"
                onClick={handleCloseImage}
                aria-label="Close image preview"
                style={{
                  border: "none",
                  borderRadius: "8px",
                  padding: "9px 16px",
                  backgroundColor: "#1f2937",
                  color: "#ffffff",
                  cursor: "pointer",
                  fontSize: "14px",
                }}
              >
                Close ✕
              </button>
            </div>

            <img
              src={previewImage.photoUrl}
              alt={`Full maintenance issue photo for ${previewImage.ticketNumber}`}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "82vh",
                objectFit: "contain",
                borderRadius: "8px",
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export default TicketsPage;
