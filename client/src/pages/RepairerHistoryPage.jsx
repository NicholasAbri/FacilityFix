import { API_URLS } from "../config/api";
import ImagePreviewModal from "../components/ImagePreviewModal";
import TicketParticipantProfile from "../components/TicketParticipantProfile";
import TicketListControls from "../components/TicketListControls";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { fetchSessionCache, getSessionCache } from "../utils/sessionCache";
import { ArrowRight, CalendarDays, Image as ImageIcon, MapPin, TriangleAlert, UserRound } from "lucide-react";

const API = API_URLS.tickets;

function statusColors(status) {
  const styles = {
    "Work Completed": {
      backgroundColor: "#f0fdf4",
      color: "#15803d",
    },
    Resolved: {
      backgroundColor: "#ecfdf5",
      color: "#047857",
    },
    Cancelled: {
      backgroundColor: "#f1f5f9",
      color: "#475569",
    },
  };

  return (
    styles[status] || {
      backgroundColor: "#f1f5f9",
      color: "#475569",
    }
  );
}

function RepairerHistoryPage({ token }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [highlightedTicketId, setHighlightedTicketId] = useState(() => location.state?.highlightTicketId || "");
  const cacheKey = "tickets:repairer";
  const [tickets, setTickets] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [error, setError] = useState("");

  // Stores the photo currently being viewed.
  const [previewImage, setPreviewImage] = useState(null);

  // Stores the selected history filter.
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("");

  // Remove the one-time dashboard request from browser history.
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
        .getElementById(`history-ticket-${highlightedTicketId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const timeout = window.setTimeout(() => setHighlightedTicketId(""), 3200);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [highlightedTicketId, tickets, loading]);

  useEffect(() => {
    let active = true;
    const refresh = (force = false) => {
      fetchSessionCache(token, cacheKey, async () => {
        const response = await fetch(API, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Could not load work history.");
        }

        return Array.isArray(data) ? data : [];
      }, { force })
        .then((allTickets) => {
          const completedJobs = allTickets
            .filter(
              (ticket) =>
                ticket.status === "Work Completed" ||
                ticket.status === "Resolved" ||
                ticket.status === "Cancelled",
            )
            .sort(
              (a, b) =>
                new Date(b.updatedAt || b.createdAt).getTime() -
                new Date(a.updatedAt || a.createdAt).getTime(),
            );

          if (active) setTickets(completedJobs);
        })
        .catch((err) => {
          if (active) setError(err.message || "Could not load work history.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    refresh();

    const refreshIfVisible = () => {
      if (!document.hidden) refresh(true);
    };
    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [token, cacheKey]);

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

  // Allow the repairer to close the image using the Escape key.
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

  // Calculate the number of jobs in each status.
  const workCompletedCount = tickets.filter(
    (ticket) => ticket.status === "Work Completed",
  ).length;

  const resolvedCount = tickets.filter(
    (ticket) => ticket.status === "Resolved",
  ).length;

  const cancelledCount = tickets.filter(
    (ticket) => ticket.status === "Cancelled",
  ).length;

  // Available history filters.
  const filters = [
    {
      value: "All",
      label: "All",
      count: tickets.length,
    },
    {
      value: "Work Completed",
      label: "Work Completed",
      count: workCompletedCount,
    },
    {
      value: "Resolved",
      label: "Resolved",
      count: resolvedCount,
    },
    {
      value: "Cancelled",
      label: "Cancelled",
      count: cancelledCount,
    },
  ];

  // Apply status, urgency and search filters to this Repairer's own history.
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const filteredTickets = tickets.filter((ticket) => {
    if (statusFilter !== "All" && ticket.status !== statusFilter) return false;

    const urgency = ticket.urgency === "Routine"
      ? "Not urgent"
      : ticket.urgency === "Urgent or safety concern"
        ? "Urgent"
        : ticket.urgency || "";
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

  return (
    <div className="manager-screen">
      {/* PAGE HEADING */}
      <div className="screen-intro">
        <div>
          <p className="eyebrow">REPAIRER WORKSPACE</p>
          <h2>Work History</h2>
          <p className="section-description">
            Review maintenance jobs you have completed.
          </p>
        </div>

        <span className="record-count">
          {tickets.length} {tickets.length === 1 ? "record" : "records"}
        </span>
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="empty-state">Loading work history...</p>
      ) : tickets.length === 0 ? (
        <section className="dashboard history-empty">
          <h3>No work history yet</h3>
          <p>
            Jobs appear here after Work Completed, Resolved or a Manager-stopped job.
          </p>
        </section>
      ) : (
        <>
          <TicketListControls
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            urgencyValue={urgencyFilter}
            onUrgencyChange={setUrgencyFilter}
            resultCount={filteredTickets.length}
            totalCount={tickets.length}
            searchPlaceholder="Ticket number, location or issue description"
          />

          {/* OVAL HISTORY FILTERS */}
          <div
            className="repairer-history-filters"
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "9px",
              margin: "20px 0",
            }}
            aria-label="Filter work history by status"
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

          {/* FILTERED WORK HISTORY */}
          {filteredTickets.length === 0 ? (
            <section className="dashboard history-empty">
              <h3>No matching work history</h3>
              <p>
                Try changing your search, urgency or status filter.
              </p>
            </section>
          ) : (
            <div className="ticket-list">
              {filteredTickets.map((ticket) => (
                <article
                  className={`ticket-card${highlightedTicketId === ticket._id ? " ticket-card--highlighted" : ""}`}
                  key={ticket._id}
                  id={`history-ticket-${ticket._id}`}
                >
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
                    <MapPin size={17} strokeWidth={1.9} aria-hidden="true" />
                    <h3>{ticket.location}</h3>
                  </div>

                  <p className="ticket-card-description">{ticket.description}</p>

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

                  <div className="ticket-details">
                    <div className="ticket-detail-row">
                      <strong><TriangleAlert size={14} strokeWidth={1.9} aria-hidden="true" /> Urgency</strong>
                      <span>{ticket.urgency || "Not specified"}</span>
                    </div>
                    <div className="ticket-detail-row">
                      <strong><UserRound size={14} strokeWidth={1.9} aria-hidden="true" /> Assigned to</strong>
                      <span>You</span>
                    </div>
                  </div>

                  {/* PHOTO WITH VISIBLE VIEW IMAGE OVERLAY */}
                  {ticket.photoUrl && (
                    <button
                      type="button"
                      className="ticket-photo-attached"
                      onClick={() => handleOpenImage(ticket)}
                      aria-label={`View attached photo for ${ticket.ticketNumber}`}
                    >
                      <span className="ticket-photo-attached-copy">
                        <ImageIcon size={16} strokeWidth={1.9} aria-hidden="true" />
                        <strong>Photo attached</strong>
                        <span>View photo</span>
                      </span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>
                  )}

                  {ticket.status === "Cancelled" && ticket.closureReason && (
                    <div className="ticket-closure-details">
                      <strong>Why work was stopped</strong>
                      <p>{ticket.closureReason}</p>
                      {ticket.closedAt && (
                        <small>Recorded: {new Date(ticket.closedAt).toLocaleString()}</small>
                      )}
                    </div>
                  )}

                  <small className="ticket-timestamp">
                    <CalendarDays size={14} strokeWidth={1.9} aria-hidden="true" />
                    Last updated:{" "}
                    {new Date(
                      ticket.updatedAt || ticket.createdAt,
                    ).toLocaleString()}
                  </small>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <ImagePreviewModal key={previewImage?.ticketNumber || "closed"} image={previewImage} onClose={handleCloseImage} />
    </div>
  );
}

export default RepairerHistoryPage;
