import { API_URLS } from "../config/api";
import { useEffect, useState } from "react";
import { fetchSessionCache, getSessionCache } from "../utils/sessionCache";
import { Link } from "react-router-dom";

const API = API_URLS.tickets;

function OverviewPage({ token, role }) {
  const cacheKey = `tickets:${role}`;
  const [tickets, setTickets] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const hasCachedData = Boolean(getSessionCache(token, cacheKey));

    if (!hasCachedData) setLoading(true);
    setError("");

    const refresh = (force = false) => {
      fetchSessionCache(token, cacheKey, async () => {
        const response = await fetch(API, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Could not load your tickets.");
        }

        return Array.isArray(data) ? data : [];
      }, { force })
        .then((data) => {
          if (active) setTickets(data);
        })
        .catch((err) => {
          if (active) setError(err.message || "Could not load your overview.");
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
  }, [token, role, cacheKey]);

  const submitted = tickets.filter(
    (ticket) => ticket.status === "Submitted",
  ).length;
  const inProgress = tickets.filter(
    (ticket) => ticket.status === "In Progress",
  ).length;
  const completed = tickets.filter(
    (ticket) => ticket.status === "Work Completed",
  ).length;
  const resolved = tickets.filter(
    (ticket) => ticket.status === "Resolved",
  ).length;

  const isReporter = role === "reporter";
  const recentTickets = [...tickets]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 5);

  const actionLink = isReporter ? "/report/new" : "/repairer/jobs";
  const actionLabel = isReporter ? "Report an issue" : "View assigned jobs";
  const listLink = isReporter ? "/report/tickets" : "/repairer/history";
  const listLabel = isReporter ? "View my tickets" : "View work history";
  const recentLink = isReporter ? "/report/tickets" : "/repairer/jobs";

  return (
    <div className="role-overview">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">
            {isReporter ? "REPORTER WORKSPACE" : "REPAIRER WORKSPACE"}
          </p>
          <h2>{isReporter ? "Welcome back" : "Your work overview"}</h2>
          <p className="section-description">
            {isReporter
              ? "Keep track of the maintenance issues you have reported."
              : "Keep track of the maintenance jobs assigned to you."}
          </p>
        </div>
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="empty-state">Loading your overview...</p>
      ) : (
        <>
          <div className="overview-stat-grid">
            <article className="overview-stat-card">
              <span>{isReporter ? "My tickets" : "Assigned jobs"}</span>
              <strong>{tickets.length}</strong>
              <small>All your maintenance records</small>
            </article>
            <article className="overview-stat-card">
              <span>Submitted</span>
              <strong>{submitted}</strong>
              <small>Awaiting work to begin</small>
            </article>
            <article className="overview-stat-card">
              <span>In progress</span>
              <strong>{inProgress}</strong>
              <small>Currently being handled</small>
            </article>
            <article className="overview-stat-card">
              <span>Work completed</span>
              <strong>{completed}</strong>
              <small>Awaiting final resolution</small>
            </article>
            <article className="overview-stat-card">
              <span>Resolved</span>
              <strong>{resolved}</strong>
              <small>Successfully closed</small>
            </article>
          </div>

          <div className="overview-shortcuts">
            <Link to={actionLink} className="shortcut-card">
              <span className="shortcut-icon">{isReporter ? "+" : "⚒"}</span>
              <strong>{actionLabel}</strong>
              <span>
                {isReporter
                  ? "Submit a new maintenance issue."
                  : "Open the jobs assigned to you."}
              </span>
            </Link>

            <Link to={listLink} className="shortcut-card">
              <span className="shortcut-icon">▤</span>
              <strong>{listLabel}</strong>
              <span>
                {isReporter
                  ? "Review your submitted maintenance reports."
                  : "Review completed and resolved work."}
              </span>
            </Link>
          </div>

          <section className="dashboard overview-panel">
            <div className="dashboard-heading">
              <div>
                <h3>
                  {isReporter ? "Recent tickets" : "Recent assigned jobs"}
                </h3>
                <p className="section-description">
                  Your five most recent maintenance records.
                </p>
              </div>
              <Link className="text-link" to={recentLink}>
                View all
              </Link>
            </div>

            {recentTickets.length === 0 ? (
              <p className="empty-state">
                {isReporter
                  ? "You haven't submitted any maintenance reports yet."
                  : "You don't have any assigned jobs yet."}
              </p>
            ) : (
              <div className="recent-ticket-list">
                {recentTickets.map((ticket) => (
                  <article className="recent-ticket-row" key={ticket._id}>
                    <div>
                      <strong>{ticket.ticketNumber}</strong>
                      <span>{ticket.location}</span>
                    </div>
                    <span className="status">{ticket.status}</span>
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

export default OverviewPage;
