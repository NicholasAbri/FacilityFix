import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { API_URLS } from "../config/api";
import { TicketProgressTimeline } from "../components/TicketProgress";

function ReporterTicketProgressPage({ token }) {
  const { ticketId } = useParams();
  const [progress, setProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadProgress = useCallback(async ({ showLoading = false } = {}) => {
    if (showLoading) setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URLS.tickets}/${ticketId}/progress`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }
      if (!response.ok) {
        throw new Error(data.message || "Unable to load ticket progress.");
      }

      setProgress(data);
    } catch (loadError) {
      setError(loadError.message || "Unable to load ticket progress.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [ticketId, token]);

  useEffect(() => {
    let isActive = true;
    Promise.resolve().then(() => {
      if (isActive) void loadProgress({ showLoading: true });
    });

    const refreshIfVisible = () => {
      if (!document.hidden) void loadProgress();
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
  }, [loadProgress]);

  if (loading) {
    return <div className="reporter-ticket-progress-page"><p className="empty-state">Loading ticket progress...</p></div>;
  }

  if (error || !progress) {
    return (
      <div className="reporter-ticket-progress-page">
        <Link className="ticket-progress-back" to="/report/tickets">← Back to My Tickets</Link>
        <p className="error-message" role="alert">{error || "Ticket progress is unavailable."}</p>
      </div>
    );
  }

  const { ticket, steps, terminalEvent } = progress;

  return (
    <div className="reporter-ticket-progress-page">
      <Link className="ticket-progress-back" to="/report/tickets">← Back to My Tickets</Link>

      <header className="ticket-progress-page-header">
        <div>
          <p className="eyebrow">MY TICKETS / TRACKING</p>
          <h2>{ticket.ticketNumber}</h2>
          <p className="section-description">Follow each stage of your maintenance request.</p>
        </div>
        <span className={`ticket-progress-status ticket-progress-status--${ticket.status.toLowerCase().replaceAll(" ", "-")}`}>
          {ticket.status}
        </span>
      </header>

      <section className="ticket-progress-summary">
        <div>
          <span>Location</span>
          <strong>{ticket.location}</strong>
        </div>
        <div>
          <span>Urgency</span>
          <strong>{ticket.urgency}</strong>
        </div>
        <div className="ticket-progress-summary-description">
          <span>Issue reported</span>
          <p>{ticket.description}</p>
        </div>
      </section>

      <section className="ticket-progress-history-panel">
        <div className="ticket-progress-history-heading">
          <div>
            <p className="eyebrow">LIVE TICKET HISTORY</p>
            <h3>Track your request</h3>
          </div>
          <span>Updates automatically</span>
        </div>
        <TicketProgressTimeline steps={steps} terminalEvent={terminalEvent} />
      </section>
    </div>
  );
}

export default ReporterTicketProgressPage;
