import { API_URLS } from "../config/api";
import TicketListControls from "../components/TicketListControls";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowRight, CalendarDays, CircleCheck, ClipboardList, MessageCircle } from "lucide-react";

const BOARD_API = `${API_URLS.tickets}/facility-board`;

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

function FacilityBoardPage({ token }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const loadBoard = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true);
    setError("");

    try {
      const response = await fetch(BOARD_API, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }
      if (!response.ok) {
        throw new Error(data.message || "Unable to load the facility board.");
      }

      setTickets(Array.isArray(data) ? data : []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load the facility board.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let isActive = true;
    Promise.resolve().then(() => {
      if (isActive) void loadBoard({ showLoading: true });
    });

    const refreshIfVisible = () => {
      if (!document.hidden) void loadBoard({ showLoading: false });
    };

    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);

    return () => {
      isActive = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [loadBoard]);

  const counts = useMemo(() => ({
    All: tickets.length,
    Submitted: tickets.filter((ticket) => ticket.status === "Submitted").length,
    "In Progress": tickets.filter((ticket) => ticket.status === "In Progress").length,
    "Work Completed": tickets.filter((ticket) => ticket.status === "Work Completed").length,
    Resolved: tickets.filter((ticket) => ticket.status === "Resolved").length,
    Rejected: tickets.filter((ticket) => ticket.status === "Rejected").length,
    Cancelled: tickets.filter((ticket) => ticket.status === "Cancelled").length,
  }), [tickets]);

  const filteredTickets = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase();

    return tickets.filter((ticket) => {
      if (statusFilter !== "All" && ticket.status !== statusFilter) return false;
      if (urgencyFilter && ticket.urgency !== urgencyFilter) return false;
      if (!query) return true;

      return [
        ticket.ticketNumber,
        ticket.location,
        ticket.description,
        ticket.urgency,
        ticket.status,
        ticket.reporterName,
        ticket.isOwnTicket ? "my report your report" : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    });
  }, [tickets, statusFilter, urgencyFilter, searchTerm]);

  const statusOptions = [
    "All",
    "Submitted",
    "In Progress",
    "Work Completed",
    "Resolved",
    "Rejected",
    "Cancelled",
  ];

  return (
    <div className="facility-board-page">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">REPORTER WORKSPACE</p>
          <h2>Facility Maintenance Board</h2>
          <p className="section-description">
            Follow maintenance issues reported across your facility. Other Reporters' contact details and private account information are not shown.
          </p>
        </div>
        <div className="facility-board-actions">
          <Link className="facility-board-secondary-action" to="/report/tickets">
            My Tickets
          </Link>
          <Link className="facility-board-primary-action" to="/report/new">
            Report an issue
          </Link>
        </div>
      </div>

      {error && <p className="error-message" role="alert">{error}</p>}

      {loading ? (
        <p className="empty-state">Loading facility maintenance...</p>
      ) : (
        <>
          <section className="facility-board-summary">
            <div>
              <div className="facility-board-summary-topline">
                <span>Facility reports</span>
                <ClipboardList size={18} strokeWidth={1.8} aria-hidden="true" />
              </div>
              <strong>{tickets.length}</strong>
            </div>
            <div>
              <div className="facility-board-summary-topline">
                <span>Still active</span>
                <Activity size={18} strokeWidth={1.8} aria-hidden="true" />
              </div>
              <strong>
                {counts.Submitted + counts["In Progress"] + counts["Work Completed"]}
              </strong>
            </div>
            <div>
              <div className="facility-board-summary-topline">
                <span>Resolved</span>
                <CircleCheck size={18} strokeWidth={1.8} aria-hidden="true" />
              </div>
              <strong>{counts.Resolved}</strong>
            </div>
          </section>

          <section className="dashboard facility-board-list">
            <div className="dashboard-heading">
              <div>
                <h3>Maintenance reports</h3>
                <p className="section-description">
                  Read-only facility-wide view. You can edit or cancel your own eligible reports in My Tickets.
                </p>
              </div>
            </div>

            <TicketListControls
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              urgencyValue={urgencyFilter}
              onUrgencyChange={setUrgencyFilter}
              resultCount={filteredTickets.length}
              totalCount={tickets.length}
              searchPlaceholder="Ticket number, location, issue or Reporter name"
            />

            <div className="facility-board-status-filters" aria-label="Filter facility reports by status">
              {statusOptions.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={statusFilter === status ? "is-active" : ""}
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                >
                  {status}
                  <span>{counts[status]}</span>
                </button>
              ))}
            </div>

            {tickets.length === 0 ? (
              <p className="empty-state">No maintenance reports have been submitted yet.</p>
            ) : filteredTickets.length === 0 ? (
              <p className="empty-state">No maintenance reports match your search and filters.</p>
            ) : (
              <div className="facility-board-ticket-list">
                {filteredTickets.map((ticket) => (
                  <article className="facility-board-ticket" key={ticket.id}>
                    <div className="facility-board-ticket-topline">
                      <strong>{ticket.ticketNumber}</strong>
                      <span className="status">{ticket.status}</span>
                    </div>
                    <div className="facility-board-ticket-title">
                      <h3>{ticket.location}</h3>
                    </div>
                    <p className="facility-board-description">{ticket.description}</p>
                    <div className="facility-board-ticket-meta">
                      <span className={ticket.urgency === "Urgent" ? "is-urgent" : ""}>
                        <strong>Urgency</strong>
                        {ticket.urgency}
                      </span>
                      <span>
                        <strong>Reported by</strong>
                        {ticket.isOwnTicket ? "You" : ticket.reporterName}
                      </span>
                      <time dateTime={ticket.createdAt || undefined}>
                        <CalendarDays size={14} strokeWidth={1.9} aria-hidden="true" />
                        <span>{formatDate(ticket.createdAt)}</span>
                      </time>
                    </div>
                    <div className="facility-board-ticket-actions">
                      {ticket.isOwnTicket && (
                        <Link
                          className="facility-board-track-link"
                          to={`/report/tickets/${ticket.id}`}
                        >
                          <span><Activity size={15} strokeWidth={1.9} aria-hidden="true" /> View Progress</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      )}
                      {!ticket.isOwnTicket && (
                        <Link
                          className="facility-board-private-message-link"
                          to={`/inbox?view=messages&ticketId=${encodeURIComponent(ticket.id)}&type=private`}
                        >
                          <MessageCircle size={15} strokeWidth={1.9} aria-hidden="true" />
                          Contact Manager privately
                        </Link>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default FacilityBoardPage;
