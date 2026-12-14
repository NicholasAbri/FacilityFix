import { API_URLS } from "../config/api";
import ImagePreviewModal from "../components/ImagePreviewModal";
import TicketParticipantProfile from "../components/TicketParticipantProfile";
import TicketListControls from "../components/TicketListControls";
import { useCallback, useEffect, useState } from "react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";
import { Link } from "react-router-dom";

const API_URL = API_URLS.tickets;

function displayUrgency(urgency) {
  const labels = {
    Routine: "Not urgent",
    "Urgent or safety concern": "Urgent",
  };

  return labels[urgency] || urgency;
}

function RepairerPage({ token }) {
  const cacheKey = "tickets:repairer";
  const [tickets, setTickets] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [updatingTicketId, setUpdatingTicketId] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("");

  const [assignmentNotification, setAssignmentNotification] = useState(null);
  const [acknowledging, setAcknowledging] = useState(false);

  // Identifies the job that should be scrolled to and highlighted.
  const [highlightRequest, setHighlightRequest] = useState({
    ticketId: null,
    version: 0,
  });

  const loadAssignedJobs = useCallback(
    async ({ showLoading = true, force = false } = {}) => {
      const hasCachedData = Boolean(getSessionCache(token, cacheKey));
      if (showLoading && !hasCachedData) setLoading(true);
      setError("");

      try {
        const assignedTickets = await fetchSessionCache(
          token,
          cacheKey,
          async () => {
            const response = await fetch(API_URL, {
              headers: { Authorization: `Bearer ${token}` },
            });
            const data = await response.json();

            if (!response.ok) {
              throw new Error(data.message || "Unable to retrieve assigned jobs.");
            }

            return Array.isArray(data) ? data : [];
          },
          { force },
        );

        setTickets(assignedTickets);

        // Find assignments that the repairer has not acknowledged.
        const pendingNotifications = assignedTickets
          .filter((ticket) => ticket.assignmentNotificationPending)
          .sort(
            (a, b) =>
              new Date(b.assignmentNotificationAt || b.updatedAt).getTime() -
              new Date(a.assignmentNotificationAt || a.updatedAt).getTime(),
          );

        setAssignmentNotification((current) => {
          if (
            current &&
            pendingNotifications.some((ticket) => ticket._id === current._id)
          ) {
            return current;
          }

          return pendingNotifications[0] || null;
        });
      } catch (err) {
        setError(err.message || "Could not connect to FacilityFix.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [token, cacheKey],
  );

  // Reuse valid assigned-job data on return visits and refresh in the background.
  useEffect(() => {
    void Promise.resolve().then(() => loadAssignedJobs({ showLoading: true }));

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadAssignedJobs({ showLoading: false, force: true });
      }
    };

    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadAssignedJobs]);

  // Automatically scroll to and highlight an acknowledged job.
  useEffect(() => {
    if (!highlightRequest.ticketId) return;

    const ticketElement = document.getElementById(
      `assigned-ticket-${highlightRequest.ticketId}`,
    );

    if (!ticketElement) return;

    // Scroll the selected job into the centre of the screen.
    ticketElement.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });

    // Restart the highlight animation, including for repeated assignments.
    ticketElement.classList.remove("assignment-ticket-highlight");

    void ticketElement.offsetWidth;

    ticketElement.classList.add("assignment-ticket-highlight");

    // Remove the animation class after the highlight fades.
    const timeout = window.setTimeout(() => {
      ticketElement.classList.remove("assignment-ticket-highlight");
    }, 3600);

    return () => {
      window.clearTimeout(timeout);
      ticketElement.classList.remove("assignment-ticket-highlight");
    };
  }, [highlightRequest.ticketId, highlightRequest.version]);

  // Acknowledge the assignment and scroll to the relevant job.
  async function handleAcknowledgeAssignment() {
    if (!assignmentNotification || acknowledging) return;

    const ticketIdToHighlight = assignmentNotification._id;

    setAcknowledging(true);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/${ticketIdToHighlight}/assignment-acknowledge`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to acknowledge this assignment.",
        );
      }

      // Close the notification and invalidate the old assigned-job list.
      invalidateSessionCache(token, cacheKey);
      setAssignmentNotification(null);

      // Refresh the assigned jobs.
      await loadAssignedJobs({ showLoading: false, force: true });

      // Trigger the scroll and highlight after the job list updates.
      setHighlightRequest((previous) => ({
        ticketId: ticketIdToHighlight,
        version: previous.version + 1,
      }));
    } catch (err) {
      setError(err.message || "Could not acknowledge assignment.");
    } finally {
      setAcknowledging(false);
    }
  }

  // Repairers can move only their assigned jobs through the first two stages.
  async function handleUpdateStatus(ticket) {
    const targetStatus = {
      Submitted: "In Progress",
      "In Progress": "Work Completed",
    }[ticket.status];

    if (!targetStatus || updatingTicketId) return;

    setUpdatingTicketId(ticket._id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/${ticket._id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: targetStatus }),
      });

      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not update this job.");
      }

      setSuccess(
        `${ticket.ticketNumber} successfully moved to ${targetStatus}.`,
      );
      invalidateSessionCache(token, cacheKey);
      await loadAssignedJobs({ showLoading: false, force: true });
    } catch (err) {
      setError(err.message || "Could not update this job.");
    } finally {
      setUpdatingTicketId(null);
    }
  }

  // Open the selected ticket photo.
  function handleOpenImage(ticket) {
    if (!ticket.photoUrl) return;

    setPreviewImage({
      photoUrl: ticket.photoUrl,
      ticketNumber: ticket.ticketNumber,
    });
  }

  // Close the image preview.
  function handleCloseImage() {
    setPreviewImage(null);
  }

  // Allow the repairer to close the image with the Escape key.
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

  // Keep only active jobs in the Assigned Jobs workspace.
  const activeTickets = tickets.filter(
    (ticket) =>
      ticket.status === "Submitted" || ticket.status === "In Progress",
  );

  // Calculate summary counts.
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

  // Apply the status, urgency and search filters to the permitted assigned jobs.
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const filteredTickets = activeTickets.filter((ticket) => {
    if (statusFilter !== "All" && ticket.status !== statusFilter) return false;

    const urgency = displayUrgency(ticket.urgency);
    if (urgencyFilter && urgency !== urgencyFilter) return false;
    if (!normalizedSearch) return true;

    return [
      ticket.ticketNumber,
      ticket.location,
      ticket.description,
      ticket.status,
      urgency,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalizedSearch);
  });

  const filters = [
    { value: "All", label: "All", count: activeTickets.length },
    { value: "Submitted", label: "Submitted", count: submittedCount },
    { value: "In Progress", label: "In Progress", count: inProgressCount },
  ];

  return (
    <div className="repairer-workspace">
      {/* ASSIGNMENT HIGHLIGHT ANIMATION */}
      <style>
        {`
          @keyframes assignmentTicketHighlight {
            0% {
              outline: 3px solid #ea580c;
              outline-offset: 0;
              box-shadow: 0 0 0 0 rgba(234, 88, 12, 0.4);
            }

            20% {
              outline: 3px solid #f97316;
              outline-offset: 4px;
              box-shadow: 0 0 0 8px rgba(234, 88, 12, 0.16);
            }

            55% {
              outline: 2px solid rgba(234, 88, 12, 0.5);
              outline-offset: 4px;
              box-shadow: 0 0 0 12px rgba(234, 88, 12, 0.06);
            }

            100% {
              outline: 0 solid transparent;
              outline-offset: 8px;
              box-shadow: 0 0 0 16px rgba(234, 88, 12, 0);
            }
          }

          .assignment-ticket-highlight {
            animation: assignmentTicketHighlight 3.5s ease-out both;
            scroll-margin-top: 100px;
          }

          @media (prefers-reduced-motion: reduce) {
            .assignment-ticket-highlight {
              animation: none;
              outline: 3px solid #ea580c;
              outline-offset: 4px;
            }
          }
        `}
      </style>

      {/* PAGE HEADING */}
      <section className="repairer-heading">
        <div>
          <p className="eyebrow">REPAIRER WORKSPACE</p>
          <h2>My Assigned Jobs</h2>
          <p className="section-description">
            View maintenance issues assigned to you that still need attention.
          </p>
        </div>

        
      </section>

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
        <p>Loading your assigned jobs...</p>
      ) : (
        <>
          {/* REPAIRER SUMMARY */}
          <section className="repairer-summary">
            <article className="summary-card total-summary">
              <span>Total Assigned</span>
              <strong>{tickets.length}</strong>
            </article>

            <article className="summary-card">
              <span>Submitted</span>
              <strong>{submittedCount}</strong>
            </article>

            <article className="summary-card">
              <span>In Progress</span>
              <strong>{inProgressCount}</strong>
            </article>

            <article className="summary-card">
              <span>Work Completed</span>
              <strong>{completedCount}</strong>
            </article>

            <article className="summary-card">
              <span>Resolved</span>
              <strong>{resolvedCount}</strong>
            </article>
          </section>

          {/* ACTIVE MAINTENANCE JOBS */}
          <section className="dashboard">
            <div className="dashboard-heading">
              <div>
                <h2>Active Maintenance Jobs</h2>
                <p className="section-description">
                  Submitted and in-progress jobs assigned to your account.
                </p>
              </div>
            </div>

            <TicketListControls
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              urgencyValue={urgencyFilter}
              onUrgencyChange={setUrgencyFilter}
              resultCount={filteredTickets.length}
              totalCount={activeTickets.length}
              searchPlaceholder="Ticket number, location or issue description"
            />

            {/* OVAL STATUS FILTERS */}
            <div
              className="repairer-status-filters"
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "9px",
                margin: "20px 0",
              }}
              aria-label="Filter assigned jobs by status"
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

            {/* FILTERED JOB LIST */}
            {filteredTickets.length === 0 ? (
              <div className="repairer-empty-state">
                <h3>
                  {activeTickets.length === 0
                    ? "No active jobs"
                    : "No jobs match your filters"}
                </h3>

                <p>
                  {activeTickets.length === 0
                    ? "You have no submitted or in-progress jobs right now."
                    : "Try changing your search, urgency or status filter."}{" "}
                  Completed jobs are available in your{" "}
                  <Link to="/repairer/history">Work History</Link>.
                </p>
              </div>
            ) : (
              <div className="ticket-list">
                {filteredTickets.map((ticket) => (
                  <article
                    className="ticket-card"
                    key={ticket._id}
                    id={`assigned-ticket-${ticket._id}`}
                  >
                    {/* TICKET HEADING */}
                    <div className="ticket-heading">
                      <strong>{ticket.ticketNumber}</strong>
                      <span
                        className="status"
                        style={{
                          backgroundColor:
                            ticket.status === "In Progress"
                              ? "#fff7ed"
                              : "#eff6ff",
                          color:
                            ticket.status === "In Progress"
                              ? "#c2410c"
                              : "#1d4ed8",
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

                    {/* MANAGER'S ASSIGNMENT INSTRUCTIONS */}
                    {ticket.assignmentNotes?.trim() && (
                      <div
                        className="assignment-instructions"
                        style={{
                          marginTop: "16px",
                          padding: "16px",
                          backgroundColor: "#fff7ed",
                          border: "1px solid #fed7aa",
                          borderLeft: "4px solid #ea580c",
                          borderRadius: "10px",
                        }}
                      >
                        <strong
                          style={{
                            display: "block",
                            color: "#9a3412",
                            fontSize: "14px",
                            marginBottom: "8px",
                          }}
                        >
                          Manager's Instructions
                        </strong>

                        <p
                          style={{
                            margin: 0,
                            color: "#7c2d12",
                            fontSize: "14px",
                            lineHeight: 1.6,
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {ticket.assignmentNotes}
                        </p>
                      </div>
                    )}

                    {/* TICKET PHOTO WITH VIEW IMAGE OVERLAY */}
                    {ticket.photoUrl && (
                      <div className="repairer-ticket-photo">
                        <button
                          type="button"
                          onClick={() => handleOpenImage(ticket)}
                          aria-label={`View image for ${ticket.ticketNumber}`}
                          title="View full image"
                          style={{
                            display: "block",
                            position: "relative",
                            width: "100%",
                            maxWidth: "360px",
                            padding: 0,
                            marginTop: "12px",
                            border: "none",
                            borderRadius: "12px",
                            overflow: "hidden",
                            background: "#111827",
                            cursor: "zoom-in",
                          }}
                        >
                          <img
                            src={ticket.photoUrl}
                            alt={`Maintenance issue for ${ticket.ticketNumber}`}
                            loading="lazy"
                            style={{
                              display: "block",
                              width: "100%",
                              maxHeight: "240px",
                              minHeight: "150px",
                              objectFit: "cover",
                            }}
                          />

                          <span
                            style={{
                              position: "absolute",
                              left: "50%",
                              bottom: "14px",
                              transform: "translateX(-50%)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "8px",
                              padding: "10px 18px",
                              borderRadius: "999px",
                              backgroundColor: "rgba(17, 24, 39, 0.92)",
                              color: "#ffffff",
                              fontSize: "14px",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              boxShadow: "0 3px 12px rgba(0,0,0,0.3)",
                              pointerEvents: "none",
                            }}
                          >
                            View image
                          </span>
                        </button>
                      </div>
                    )}

                    <div className="ticket-profile-actions" aria-label="Ticket participant profiles">
                      {ticket.reporter && (
                        <TicketParticipantProfile
                          token={token}
                          ticketId={ticket._id}
                          participantId={ticket.reporter}
                          label="Reporter"
                        />
                      )}
                    </div>

                    {/* TICKET DETAILS */}
                    <div className="ticket-details">
                      <div className="ticket-detail-row">
                        <strong>Urgency</strong>
                        <span>{displayUrgency(ticket.urgency)}</span>
                      </div>
                      <div className="ticket-detail-row">
                        <strong>Assigned to</strong>
                        <span>You</span>
                      </div>
                    </div>

                    <small className="ticket-timestamp">
                      Reported: {new Date(ticket.createdAt).toLocaleString()}
                    </small>

                    <div className="repairer-ticket-actions">
                      <button
                        type="button"
                        className="repairer-ticket-status-action"
                        onClick={() => handleUpdateStatus(ticket)}
                        disabled={Boolean(updatingTicketId)}
                      >
                        {updatingTicketId === ticket._id
                          ? "Updating..."
                          : ticket.status === "Submitted"
                            ? "Start Work →"
                            : "Mark Work Completed ✓"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* NEW JOB ASSIGNMENT NOTIFICATION */}
      {assignmentNotification && (
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2000,
            backgroundColor: "rgba(15, 23, 42, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px",
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-assignment-title"
            aria-describedby="new-assignment-description"
            style={{
              width: "100%",
              maxWidth: "390px",
              backgroundColor: "#ffffff",
              borderRadius: "16px",
              padding: "22px 20px",
              textAlign: "center",
              boxShadow: "0 20px 55px rgba(0,0,0,0.3)",
            }}
          >
            <div
              style={{
                width: "54px",
                height: "54px",
                borderRadius: "50%",
                backgroundColor: "#dcfce7",
                color: "#15803d",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 13px",
                fontSize: "30px",
                fontWeight: 700,
              }}
            >
              ✓
            </div>

            <p
              style={{
                color: "#15803d",
                fontSize: "11px",
                fontWeight: 800,
                letterSpacing: "1.2px",
                marginBottom: "7px",
              }}
            >
              NEW MAINTENANCE ASSIGNMENT
            </p>

            <h2
              id="new-assignment-title"
              style={{
                color: "#0f172a",
                fontSize: "21px",
                fontWeight: 800,
                margin: "0 0 8px",
              }}
            >
              New Job Assigned!
            </h2>

            <p
              id="new-assignment-description"
              style={{
                color: "#64748b",
                fontSize: "13px",
                lineHeight: 1.6,
                margin: "0 0 16px",
              }}
            >
              The Facility Manager has assigned a maintenance job to you.
            </p>

            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "11px",
                padding: "13px",
                marginBottom: "15px",
                textAlign: "left",
              }}
            >
              <p
                style={{
                  color: "#64748b",
                  fontSize: "10px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.8px",
                  marginBottom: "4px",
                }}
              >
                Ticket Reference
              </p>

              <strong
                style={{
                  color: "#ea580c",
                  fontSize: "19px",
                  overflowWrap: "anywhere",
                }}
              >
                {assignmentNotification.ticketNumber}
              </strong>

              <p
                style={{
                  color: "#64748b",
                  fontSize: "10px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.8px",
                  margin: "13px 0 4px",
                }}
              >
                Maintenance Location
              </p>

              <strong
                style={{
                  color: "#0f172a",
                  fontSize: "14px",
                  overflowWrap: "anywhere",
                }}
              >
                {assignmentNotification.location}
              </strong>

              {assignmentNotification.assignmentNotes?.trim() && (
                <>
                  <p
                    style={{
                      color: "#64748b",
                      fontSize: "10px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.8px",
                      margin: "13px 0 5px",
                    }}
                  >
                    Manager's Instructions
                  </p>

                  <p
                    style={{
                      color: "#334155",
                      fontSize: "13px",
                      lineHeight: 1.5,
                      margin: 0,
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {assignmentNotification.assignmentNotes}
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleAcknowledgeAssignment}
              disabled={acknowledging}
              style={{
                width: "100%",
                padding: "12px 15px",
                border: "none",
                borderRadius: "9px",
                backgroundColor: acknowledging ? "#94a3b8" : "#ea580c",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 700,
                cursor: acknowledging ? "wait" : "pointer",
              }}
            >
              {acknowledging ? "Acknowledging..." : "Acknowledge & View Job"}
            </button>
          </div>
        </div>
      )}

      <ImagePreviewModal key={previewImage?.ticketNumber || "closed"} image={previewImage} onClose={handleCloseImage} />
    </div>
  );
}

export default RepairerPage;
