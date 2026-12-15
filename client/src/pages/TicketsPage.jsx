import LoadingSpinner from "../components/LoadingSpinner";
import FacilitySelect from "../components/FacilitySelect";
import { API_URLS } from "../config/api";
import ImagePreviewModal from "../components/ImagePreviewModal";
import FacilityLocationSelector from "../components/FacilityLocationSelector";
import TicketReasonModal from "../components/TicketReasonModal";
import TicketListControls from "../components/TicketListControls";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarDays } from "lucide-react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";
import { useCallback, useEffect, useRef, useState } from "react";

const API_URL = API_URLS.tickets;

const MANAGER_NEXT_STATUS = {
  "Work Completed": "Resolved",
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
    Rejected: { background: "#fef2f2", color: "#b91c1c" },
    Cancelled: { background: "#f1f5f9", color: "#475569" },
  };

  return styles[status] || { background: "#f1f5f9", color: "#475569" };
}


function LocationReviewPanel({ token, ticket, facility, facilityLoading, facilityError, onReviewed }) {
  const [floorId, setFloorId] = useState("");
  const [spaceTypeId, setSpaceTypeId] = useState("");
  const [spaceName, setSpaceName] = useState(
    (ticket.locationSnapshot?.description || "").slice(0, 120),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const activeFloors = (facility?.floors || []).filter((floor) => floor.status === "active");
  const activeSpaceTypes = (facility?.spaceTypes || []).filter((type) => type.status === "active");

  const selectedFloorId = floorId || activeFloors[0]?.id || "";
  const selectedSpaceTypeId = spaceTypeId || activeSpaceTypes[0]?.id || "";

  async function submitReview(action) {
    setSaving(true);
    setError("");

    try {
      const body = action === "add_to_catalogue"
        ? { action, floorId: selectedFloorId, spaceTypeId: selectedSpaceTypeId, spaceName }
        : { action };

      const response = await fetch(`${API_URL}/${ticket._id}/location-review`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not complete the location review.");
      }

      await onReviewed(data.message || "Location review completed.");
    } catch (reviewError) {
      setError(reviewError.message || "Could not complete the location review.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="ticket-location-review" aria-label="Review unlisted location">
      <div>
        <strong>Location review required</strong>
        <p>{ticket.locationSnapshot?.description || ticket.location}</p>
        <small>This review is separate from the ticket status. Assignment and repair can continue.</small>
      </div>

      {facilityLoading ? (
        <div className="facility-location-message"><LoadingSpinner label="Loading facility locations" size="small" /></div>
      ) : facilityError ? (
        <p className="error-message" role="alert">{facilityError}</p>
      ) : (
        <details className="ticket-location-review-add">
          <summary>Add this location to the facility catalogue</summary>
          {activeFloors.length && activeSpaceTypes.length ? (
            <form onSubmit={(event) => {
              event.preventDefault();
              submitReview("add_to_catalogue");
            }}>
              <label htmlFor={`review-floor-${ticket._id}`}>Floor / level</label>
              <FacilitySelect
                id={`review-floor-${ticket._id}`}
                value={selectedFloorId}
                onChange={(event) => setFloorId(event.target.value)}
                disabled={saving}
                required
              >
                {activeFloors.map((floor) => (
                  <option key={floor.id} value={floor.id}>{floor.name}</option>
                ))}
              </FacilitySelect>

              <label htmlFor={`review-type-${ticket._id}`}>Space type</label>
              <FacilitySelect
                id={`review-type-${ticket._id}`}
                value={selectedSpaceTypeId}
                onChange={(event) => setSpaceTypeId(event.target.value)}
                disabled={saving}
                required
              >
                {activeSpaceTypes.map((type) => (
                  <option key={type.id} value={type.id}>{type.name}</option>
                ))}
              </FacilitySelect>

              <label htmlFor={`review-name-${ticket._id}`}>Catalogue space name</label>
              <input
                id={`review-name-${ticket._id}`}
                value={spaceName}
                onChange={(event) => setSpaceName(event.target.value)}
                maxLength={120}
                required
                disabled={saving}
              />

              <button type="submit" disabled={saving || !selectedFloorId || !selectedSpaceTypeId}>
                {saving ? "Adding..." : "Add to catalogue and complete review"}
              </button>
            </form>
          ) : (
            <p className="facility-location-message">Add an active floor and space type before adding this location to the catalogue.</p>
          )}
        </details>
      )}

      <div className="ticket-location-review-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={() => submitReview("mark_reviewed")}
          disabled={saving}
        >
          {saving ? "Saving..." : "Mark reviewed without adding"}
        </button>
      </div>

      {error && <p className="error-message" role="alert">{error}</p>}
    </section>
  );
}

function TicketsPage({ token, title = "Tickets Dashboard" }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [highlightedTicketId, setHighlightedTicketId] = useState(() => location.state?.highlightTicketId || "");
  const cacheKey = title === "All Maintenance Tickets" ? "tickets:manager" : "tickets:reporter";
  const [tickets, setTickets] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [editingTicket, setEditingTicket] = useState(null);
  const [editForm, setEditForm] = useState({
    locationSelection: {
      locationType: "registered",
      floorId: "",
      spaceTypeId: "",
      spaceId: "",
      unlistedLocationDescription: "",
    },
    description: "",
    urgency: "Not urgent",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [previewImage, setPreviewImage] = useState(null);
  const [updatingTicketId, setUpdatingTicketId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("");
  const [facility, setFacility] = useState(null);
  const [facilityLoading, setFacilityLoading] = useState(false);
  const [facilityError, setFacilityError] = useState("");
  const [decisionTicket, setDecisionTicket] = useState(null);
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef(null);

  const isManagerView = title === "All Maintenance Tickets";
  // Remove the one-time highlight request from browser history without
  // scheduling React state updates from inside an effect.
  useEffect(() => {
    if (!location.state?.highlightTicketId) return;

    const remainingState = { ...location.state };
    delete remainingState.highlightTicketId;

    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: Object.keys(remainingState).length ? remainingState : null,
    });
  }, [
    location.state,
    location.pathname,
    location.search,
    location.hash,
    navigate,
  ]);

  useEffect(() => {
    if (!highlightedTicketId || loading) return undefined;
    if (!tickets.some((ticket) => ticket._id === highlightedTicketId)) return undefined;

    const frame = window.requestAnimationFrame(() => {
      document
        .getElementById(`ticket-card-${highlightedTicketId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const timeout = window.setTimeout(() => setHighlightedTicketId(""), 3200);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [highlightedTicketId, tickets, loading]);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  function showCancellationToast(message) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(""), 4000);
  }

  useEffect(() => {
    if (!isManagerView) return undefined;

    const controller = new AbortController();

    async function loadFacilityCatalogue() {
      setFacilityLoading(true);
      setFacilityError("");

      try {
        const response = await fetch(`${API_URLS.facility}?includeArchived=true`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Could not load facility locations.");
        }

        setFacility(data.facility || null);
      } catch (loadError) {
        if (loadError.name !== "AbortError") {
          setFacilityError(loadError.message || "Could not load facility locations.");
        }
      } finally {
        if (!controller.signal.aborted) setFacilityLoading(false);
      }
    }

    loadFacilityCatalogue();
    return () => controller.abort();
  }, [token, isManagerView]);

  const loadTickets = useCallback(
    async ({ showLoading = true, force = false } = {}) => {
      const hasCachedData = Boolean(getSessionCache(token, cacheKey));
      if (showLoading && !hasCachedData) setLoading(true);
      setError("");

      try {
        const loadedTickets = await fetchSessionCache(
          token,
          cacheKey,
          async () => {
            const response = await fetch(API_URL, {
              headers: { Authorization: `Bearer ${token}` },
            });
            const data = await response.json();

            if (response.status === 401) {
              throw new Error("Your session has expired. Please log in again.");
            }
            if (!response.ok) {
              throw new Error(data.message || "Could not load tickets.");
            }

            return Array.isArray(data) ? data : [];
          },
          { force },
        );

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
            updatedTicket.hasBeenAssigned ||
            updatedTicket.status !== "Submitted"
          ) {
            return null;
          }

          return updatedTicket;
        });
      } catch (err) {
        setError(err.message || "Could not connect to FacilityFix.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [token, cacheKey],
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadTickets({ showLoading: true }));

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadTickets({ showLoading: false, force: true });
      }
    };

    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [loadTickets]);

  async function handleLocationReviewed(message) {
    setSuccess(message);
    invalidateSessionCache(token, cacheKey);
    await loadTickets({ showLoading: false, force: true });
  }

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
    if (ticket.status !== "Submitted" || ticket.assignedRepairer || ticket.hasBeenAssigned) {
      setError(
        "This ticket can no longer be edited because it has been assigned or its status has changed.",
      );
      return;
    }

    setEditingTicket(ticket);

    setEditForm({
      locationSelection: ticket.locationType === "registered"
        ? {
            locationType: "registered",
            floorId: ticket.floorId || "",
            spaceTypeId: ticket.spaceTypeId || "",
            spaceId: ticket.spaceId || "",
            unlistedLocationDescription: "",
          }
        : {
            locationType: "unlisted",
            floorId: "",
            spaceTypeId: "",
            spaceId: "",
            unlistedLocationDescription: ticket.locationSnapshot?.description || ticket.location || "",
          },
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

  // The manager's only status action is final resolution after repairer completion.
  async function handleAdvanceStatus(ticket) {
    const targetStatus = MANAGER_NEXT_STATUS[ticket.status];

    if (!targetStatus) return;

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

      invalidateSessionCache(token, cacheKey);
      await loadTickets({ showLoading: false, force: true });
    } catch (err) {
      setError(err.message || "Could not update ticket status.");
    } finally {
      setUpdatingTicketId(null);
    }
  }


  async function handleTicketDecision(reason) {
    if (!decisionTicket) return;

    const { ticket, action } = decisionTicket;
    const endpointByAction = {
      cancel: "cancel",
      reject: "reject",
      cancelAssignment: "cancel-assignment",
      stopWork: "stop-work",
    };
    const endpoint = endpointByAction[action];
    if (!endpoint) return;

    setUpdatingTicketId(ticket._id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/${ticket._id}/${endpoint}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason }),
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }
      if (!response.ok) {
        throw new Error(data.message || "Unable to complete this ticket action.");
      }

      const cancelledTicket = action === "cancel" || action === "stopWork";

      if (cancelledTicket) {
        setSuccess("");
        showCancellationToast(
          isManagerView
            ? `${ticket.ticketNumber} has been cancelled successfully.`
            : `Your ticket ${ticket.ticketNumber} has been cancelled successfully.`,
        );
      } else {
        setSuccess(data.message || "Ticket decision recorded.");
      }

      setDecisionTicket(null);
      invalidateSessionCache(token, cacheKey);
      await loadTickets({ showLoading: false, force: true });
    } catch (decisionError) {
      setError(decisionError.message || "Unable to complete this ticket action.");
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
      editingTicket.hasBeenAssigned ||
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
        body: JSON.stringify({
          ...editForm.locationSelection,
          description: editForm.description,
          urgency: editForm.urgency,
        }),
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

      invalidateSessionCache(token, cacheKey);
      await loadTickets({ showLoading: false, force: true });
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

  const rejectedCount = tickets.filter(
    (ticket) => ticket.status === "Rejected",
  ).length;

  const cancelledCount = tickets.filter(
    (ticket) => ticket.status === "Cancelled",
  ).length;

  const statusDistribution = [
    { label: "Submitted", count: submittedCount, tone: "submitted" },
    { label: "In progress", count: inProgressCount, tone: "progress" },
    { label: "Work completed", count: completedCount, tone: "completed" },
    { label: "Resolved", count: resolvedCount, tone: "resolved" },
    { label: "Rejected", count: rejectedCount, tone: "rejected" },
    { label: "Cancelled", count: cancelledCount, tone: "cancelled" },
  ];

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
    { value: "Rejected", label: "Rejected", count: rejectedCount },
    { value: "Cancelled", label: "Cancelled", count: cancelledCount },
  ];

  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const filteredTickets = tickets.filter((ticket) => {
    if (statusFilter !== "All" && ticket.status !== statusFilter) return false;

    const normalizedTicketUrgency = displayUrgency(ticket.urgency);
    if (urgencyFilter && normalizedTicketUrgency !== urgencyFilter) return false;

    if (!normalizedSearch) return true;

    const searchableValues = [
      ticket.ticketNumber,
      ticket.location,
      ticket.description,
      ticket.status,
      normalizedTicketUrgency,
      ticket.assignedRepairer?.name,
    ];

    return searchableValues
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalizedSearch);
  });

  return (
    <section className="dashboard">
      {toast && (
        <div className="profile-toast success" role="status" aria-live="polite">
          <span>{toast}</span>
          <button
            type="button"
            className="profile-toast-close"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            ×
          </button>
        </div>
      )}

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

        
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {success && (
        <p className="success-message action-success-toast" role="status">
          {success}
        </p>
      )}

      {loading ? (
        <LoadingSpinner label="Loading tickets" />
      ) : (
        <>
          {/* TICKET STATISTICS */}
          <section className="ticket-statistics" aria-labelledby="ticket-statistics-title">
            <div className="ticket-statistics-heading">
              <div>
                <h3 id="ticket-statistics-title">Ticket statistics</h3>
                <p className="section-description">
                  {title === "My Tickets"
                    ? "A breakdown of your reports by their current status."
                    : "A breakdown of facility tickets by their current status."}
                </p>
              </div>
              <div className="ticket-statistics-total">
                <strong>{tickets.length}</strong>
                <span>Total tickets</span>
              </div>
            </div>

            <div className="ticket-status-distribution" aria-label="Ticket status distribution">
              <div className="ticket-status-distribution-heading">
                <span>Status distribution</span>
                <span>{tickets.length} total</span>
              </div>
              <div
                className="ticket-status-distribution-track"
                role="img"
                aria-label={statusDistribution.map((item) => `${item.label}: ${item.count}`).join(", ")}
              >
                {tickets.length > 0 ? statusDistribution.filter((item) => item.count > 0).map((item) => (
                  <span
                    key={item.label}
                    className={`ticket-status-segment ticket-status-segment--${item.tone}`}
                    style={{ width: `${(item.count / tickets.length) * 100}%` }}
                  />
                )) : (
                  <span className="ticket-status-segment ticket-status-segment--empty" />
                )}
              </div>
            </div>

            <div className="ticket-summary-grid">
              <article className="summary-card summary-card--submitted">
                <span>Submitted</span>
                <strong>{submittedCount}</strong>
              </article>
              <article className="summary-card summary-card--progress">
                <span>In progress</span>
                <strong>{inProgressCount}</strong>
              </article>
              <article className="summary-card summary-card--completed">
                <span>Work completed</span>
                <strong>{completedCount}</strong>
              </article>
              <article className="summary-card summary-card--resolved">
                <span>Resolved</span>
                <strong>{resolvedCount}</strong>
              </article>
              <article className="summary-card summary-card--rejected">
                <span>Rejected</span>
                <strong>{rejectedCount}</strong>
              </article>
              <article className="summary-card summary-card--cancelled">
                <span>Cancelled</span>
                <strong>{cancelledCount}</strong>
              </article>
            </div>
          </section>

          <TicketListControls
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            urgencyValue={urgencyFilter}
            onUrgencyChange={setUrgencyFilter}
            resultCount={filteredTickets.length}
            totalCount={tickets.length}
            searchPlaceholder={
              isManagerView
                ? "Ticket number, location or issue description"
                : "Ticket number, location, issue or assigned Repairer"
            }
          />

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
              <p>No tickets match your search and filters.</p>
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
                const nextStatus = MANAGER_NEXT_STATUS[ticket.status];

                const canReporterEdit =
                  title === "My Tickets" &&
                  ticket.status === "Submitted" &&
                  !ticket.assignedRepairer &&
                  !ticket.hasBeenAssigned;

                const canReporterCancel =
                  title === "My Tickets" &&
                  ticket.status === "Submitted" &&
                  !ticket.assignedRepairer &&
                  !ticket.hasBeenAssigned;

                const canManagerReject =
                  isManagerView &&
                  ticket.status === "Submitted" &&
                  !ticket.assignedRepairer &&
                  !ticket.hasBeenAssigned;

                const canManagerCancelAssignment =
                  isManagerView &&
                  ticket.status === "Submitted" &&
                  Boolean(ticket.assignedRepairer);

                const canManagerStopWork =
                  isManagerView &&
                  ticket.status === "In Progress" &&
                  Boolean(ticket.assignedRepairer);

                return (
                  <article
                    className={`ticket-card${highlightedTicketId === ticket._id ? " ticket-card--highlighted" : ""}`}
                    key={ticket._id}
                    id={`ticket-card-${ticket._id}`}
                  >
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

                    <div className="ticket-card-title">
                      <h3>{ticket.location}</h3>
                    </div>

                    {ticket.locationType === "unlisted" && ticket.locationReviewStatus === "completed" && (
                      <p className="ticket-location-reviewed">Location review completed</p>
                    )}

                    {isManagerView && ticket.locationType === "unlisted" && ticket.locationReviewStatus === "pending" && (
                      <LocationReviewPanel
                        token={token}
                        ticket={ticket}
                        facility={facility}
                        facilityLoading={facilityLoading}
                        facilityError={facilityError}
                        onReviewed={handleLocationReviewed}
                      />
                    )}

                    <p className="ticket-card-description">{ticket.description}</p>

                    {/* TICKET PHOTO */}
                    {ticket.photoUrl && (
                      <button
                        type="button"
                        className="ticket-photo-attached"
                        onClick={() => handleOpenImage(ticket)}
                        aria-label={`View attached photo for ${ticket.ticketNumber}`}
                      >
                        <img
                          className="ticket-photo-attached-thumbnail"
                          src={ticket.photoUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                        <span className="ticket-photo-attached-copy">
                          <strong>Photo attached</strong>
                          <span>View full photo</span>
                        </span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </button>
                    )}

                    <div className="ticket-card-meta">
                      <div className="ticket-card-meta-item">
                        <span className="ticket-card-meta-label">Urgency</span>
                        <strong>{displayUrgency(ticket.urgency)}</strong>
                      </div>
                      <div className="ticket-card-meta-item">
                        <span className="ticket-card-meta-label">Assigned to</span>
                        <strong>{ticket.assignedRepairer?.name || "Awaiting assignment"}</strong>
                      </div>
                    </div>

                    <small className="ticket-timestamp">
                      <CalendarDays size={14} strokeWidth={1.9} aria-hidden="true" />
                      <span>Created: {new Date(ticket.createdAt).toLocaleString()}</span>
                    </small>

                    {(ticket.status === "Rejected" || ticket.status === "Cancelled") &&
                      ticket.closureReason && (
                        <div className="ticket-closure-details">
                          <strong>
                            {ticket.status === "Rejected" ? "Rejection reason" : "Cancellation reason"}
                          </strong>
                          <p>{ticket.closureReason}</p>
                          {ticket.closedAt && (
                            <small>Recorded: {new Date(ticket.closedAt).toLocaleString()}</small>
                          )}
                        </div>
                      )}

                    {/* MANAGER-ONLY ACTION */}
                    {isManagerView && (
                      <div
                        className="ticket-management-actions"
                      >
                        {nextStatus ? (
                          <button
                            type="button"
                            onClick={() => handleAdvanceStatus(ticket)}
                            disabled={updatingTicketId === ticket._id}
                            style={{
                              display: "block",
                              width: "100%",
                              padding: "12px 16px",
                              border: "none",
                              borderRadius: "9px",
                              backgroundColor: "#15803d",
                              color: "#ffffff",
                              fontWeight: 700,
                              fontSize: "14px",
                              cursor: "pointer",
                              opacity:
                                updatingTicketId === ticket._id ? 0.7 : 1,
                            }}
                          >
                            {updatingTicketId === ticket._id
                              ? "Updating..."
                              : "Mark as Resolved ✓"}
                          </button>
                        ) : ticket.status === "Resolved" ? (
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
                        ) : ["Cancelled", "Rejected"].includes(ticket.status) ? (
                          <p className="section-description">
                            This ticket is closed and remains in the facility records.
                          </p>
                        ) : (
                          <p className="section-description">
                            {ticket.status === "Submitted"
                              ? "Waiting for the assigned repairer to start work."
                              : "Waiting for the assigned repairer to mark work completed."}
                          </p>
                        )}

                        {(canManagerReject || canManagerCancelAssignment || canManagerStopWork) && (
                          <div className="ticket-decision-actions">
                            {canManagerReject && (
                              <button
                                type="button"
                                className="ticket-decision-danger"
                                onClick={() => setDecisionTicket({ ticket, action: "reject" })}
                                disabled={updatingTicketId === ticket._id}
                              >
                                Reject Ticket
                              </button>
                            )}
                            {canManagerCancelAssignment && (
                              <button
                                type="button"
                                className="ticket-decision-secondary"
                                onClick={() => setDecisionTicket({ ticket, action: "cancelAssignment" })}
                                disabled={updatingTicketId === ticket._id}
                              >
                                Cancel Assignment
                              </button>
                            )}
                            {canManagerStopWork && (
                              <button
                                type="button"
                                className="ticket-decision-danger"
                                onClick={() => setDecisionTicket({ ticket, action: "stopWork" })}
                                disabled={updatingTicketId === ticket._id}
                              >
                                Stop Work &amp; Cancel Ticket
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* REPORTER EDITING */}
                    {(canReporterEdit || canReporterCancel) && editingTicket?._id !== ticket._id && (
                      <div className="ticket-actions">
                        <button
                          type="button"
                          className="edit-ticket-button"
                          onClick={() => handleStartEdit(ticket)}
                        >
                          Edit Ticket
                        </button>
                        {canReporterCancel && (
                          <button
                            type="button"
                            className="ticket-decision-danger"
                            onClick={() => setDecisionTicket({ ticket, action: "cancel" })}
                            disabled={updatingTicketId === ticket._id}
                          >
                            Cancel Ticket
                          </button>
                        )}
                      </div>
                    )}

                    {canReporterEdit && editingTicket?._id === ticket._id && (
                      <form
                        className="ticket-edit-form"
                        onSubmit={handleSaveEdit}
                      >
                        <h3>Edit {ticket.ticketNumber}</h3>

                        <FacilityLocationSelector
                          token={token}
                          value={editForm.locationSelection}
                          onChange={(locationSelection) => setEditForm((current) => ({
                            ...current,
                            locationSelection,
                          }))}
                          disabled={savingEdit}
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

                        <FacilitySelect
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
                        </FacilitySelect>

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

                    {!isManagerView && (
                      <Link className="ticket-view-progress" to={`/report/tickets/${ticket._id}`}>
                        View Progress <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {decisionTicket && (
        <TicketReasonModal
        open={true}
        ticketNumber={decisionTicket?.ticket?.ticketNumber || ""}
        title={
          decisionTicket?.action === "cancel" ? "Cancel this ticket?" :
          decisionTicket?.action === "reject" ? "Reject this ticket?" :
          decisionTicket?.action === "cancelAssignment" ? "Cancel this assignment?" :
          "Stop work and cancel this ticket?"
        }
        description={
          decisionTicket?.action === "cancel"
            ? "You can cancel only before a Repairer has ever been assigned. This action is immediate and will remain in the ticket records."
            : decisionTicket?.action === "reject"
              ? "Reject only if this unassigned ticket should not proceed. The Reporter will be notified."
              : decisionTicket?.action === "cancelAssignment"
                ? "The ticket will return to the unassigned queue. The Reporter and former Repairer will be notified."
                : "This is for exceptional circumstances only. The Reporter and assigned Repairer will be notified."
        }
        confirmLabel={
          decisionTicket?.action === "cancel" ? "Cancel Ticket" :
          decisionTicket?.action === "reject" ? "Reject Ticket" :
          decisionTicket?.action === "cancelAssignment" ? "Cancel Assignment" :
          "Stop Work"
        }
        isLoading={Boolean(updatingTicketId)}
        onConfirm={handleTicketDecision}
        onCancel={() => setDecisionTicket(null)}
        />
      )}

      <ImagePreviewModal key={previewImage?.ticketNumber || "closed"} image={previewImage} onClose={handleCloseImage} />
    </section>
  );
}

export default TicketsPage;
