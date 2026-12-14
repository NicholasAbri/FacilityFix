import { API_URLS } from "../config/api";
import DashboardGreeting from "../components/DashboardGreeting";
import DashboardStatusBreakdown from "../components/DashboardStatusBreakdown";
import { useEffect, useState } from "react";
import { fetchSessionCache, getSessionCache } from "../utils/sessionCache";
import { Link } from "react-router-dom";
import { CircleCheck, ClipboardCheck, ClipboardList, Clock, Wrench } from "lucide-react";

const API = API_URLS.tickets;

function OverviewPage({ token, role, user }) {
  const cacheKey = `tickets:${role}`;
  const [tickets, setTickets] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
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

  const isReporter = role === "reporter";
  const submitted = tickets.filter((ticket) => ticket.status === "Submitted").length;
  const inProgress = tickets.filter((ticket) => ticket.status === "In Progress").length;
  const completed = tickets.filter((ticket) => ticket.status === "Work Completed").length;
  const resolved = tickets.filter((ticket) => ticket.status === "Resolved").length;

  const recentTickets = [...tickets]
    .sort((a, b) => {
      const aDate = new Date(isReporter ? a.createdAt || 0 : a.updatedAt || a.createdAt || 0).getTime();
      const bDate = new Date(isReporter ? b.createdAt || 0 : b.updatedAt || b.createdAt || 0).getTime();
      return bDate - aDate;
    })
    .slice(0, 5);

  const statusItems = [
    { label: "Submitted", value: submitted, tone: "submitted" },
    { label: "In progress", value: inProgress, tone: "in-progress" },
    { label: "Work completed", value: completed, tone: "completed" },
    { label: "Resolved", value: resolved, tone: "resolved" },
  ];

  const metrics = isReporter
    ? [
        { label: "My reports", value: tickets.length, description: "Reports you have submitted", icon: ClipboardList },
        { label: "Submitted", value: submitted, description: "Waiting for work to begin", icon: Clock },
        { label: "In progress", value: inProgress, description: "Currently being handled", icon: Wrench },
        { label: "Resolved", value: resolved, description: "Successfully closed", icon: CircleCheck },
      ]
    : [
        { label: "Assigned jobs", value: tickets.length, description: "Jobs assigned to you", icon: ClipboardList },
        { label: "New assignments", value: submitted, description: "Ready for you to start", icon: Clock },
        { label: "In progress", value: inProgress, description: "Jobs you are handling", icon: Wrench },
        { label: "Awaiting review", value: completed, description: "Work completed; Manager review needed", icon: ClipboardCheck },
      ];

  const firstAction = isReporter
    ? { to: "/report/new", label: "Report an issue", description: "Submit a new maintenance report." }
    : { to: "/repairer/jobs", label: "View assigned jobs", description: "Open your current maintenance assignments." };
  const secondAction = isReporter
    ? { to: "/report/tickets", label: "My tickets", description: "Track the reports you have submitted." }
    : { to: "/repairer/history", label: "Work history", description: "Review your completed and resolved work." };

  const recentTitle = isReporter ? "Recently submitted reports" : "Recently updated jobs";
  const recentDescription = isReporter
    ? "Your latest maintenance reports."
    : "Your latest assigned jobs and their current progress.";
  const recentLink = isReporter ? "/report/tickets" : "/repairer/jobs";
  const recentTicketPath = (ticket) => {
    if (isReporter) return recentLink;
    return ["Work Completed", "Resolved", "Cancelled"].includes(ticket.status)
      ? "/repairer/history"
      : "/repairer/jobs";
  };

  return (
    <div className="role-overview">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">
            {isReporter ? "REPORTER WORKSPACE" : "REPAIRER WORKSPACE"}
          </p>
          <DashboardGreeting
            name={user?.name}
            description={
              isReporter
                ? "Here is an overview of the maintenance issues you have reported."
                : "Here is an overview of the maintenance jobs assigned to you."
            }
          />
        </div>
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="empty-state">Loading your dashboard...</p>
      ) : (
        <>
          <div className="overview-stat-grid role-overview-metrics">
            {metrics.map((metric) => (
              <article className="overview-stat-card" key={metric.label}>
                <div className="overview-stat-card-topline">
                  <span>{metric.label}</span>
                  <metric.icon className="overview-stat-icon" size={19} strokeWidth={1.8} aria-hidden="true" />
                </div>
                <strong>{metric.value}</strong>
                <small>{metric.description}</small>
              </article>
            ))}
          </div>

          <div className="role-dashboard-grid">
            <DashboardStatusBreakdown
              title={isReporter ? "My report status" : "My job status"}
              description={
                isReporter
                  ? "See where your submitted maintenance reports stand."
                  : "See the current progress of your assigned jobs."
              }
              total={tickets.length}
              items={statusItems}
            />

            <section className="dashboard role-quick-actions">
              <div className="dashboard-heading">
                <div>
                  <h3>Quick actions</h3>
                  <p className="section-description">
                    {isReporter ? "Common reporting tasks." : "Common job tasks."}
                  </p>
                </div>
              </div>
              <div className="dashboard-action-list">
                <Link className="dashboard-action-link dashboard-action-link--primary" to={firstAction.to}>
                  <strong>{firstAction.label}</strong>
                  <span>{firstAction.description}</span>
                </Link>
                <Link className="dashboard-action-link" to={secondAction.to}>
                  <strong>{secondAction.label}</strong>
                  <span>{secondAction.description}</span>
                </Link>
              </div>
            </section>
          </div>

          <section className="dashboard overview-panel role-recent-panel">
            <div className="dashboard-heading">
              <div>
                <h3>{recentTitle}</h3>
                <p className="section-description">{recentDescription}</p>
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
              <div className="dashboard-recent-list">
                {recentTickets.map((ticket) => {
                  const updateDate = new Date(
                    isReporter ? ticket.createdAt || "" : ticket.updatedAt || ticket.createdAt || "",
                  );
                  const dateLabel = Number.isNaN(updateDate.getTime())
                    ? "Date unavailable"
                    : updateDate.toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                      });

                  return (
                    <Link
                      className="dashboard-recent-row"
                      key={ticket._id}
                      to={recentTicketPath(ticket)}
                      state={{ highlightTicketId: ticket._id }}
                    >
                      <span className="dashboard-recent-copy">
                        <strong>{ticket.ticketNumber}</strong>
                        <span>{ticket.location}</span>
                        <small>{isReporter ? "Submitted" : "Updated"} {dateLabel}</small>
                      </span>
                      <span className="status">{ticket.status}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default OverviewPage;
