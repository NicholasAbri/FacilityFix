import LoadingSpinner from "../components/LoadingSpinner";
import FacilitySelect from "../components/FacilitySelect";
import DashboardGreeting from "../components/DashboardGreeting";
import DashboardStatusBreakdown from "../components/DashboardStatusBreakdown";
import TicketListControls from "../components/TicketListControls";
import ManagementListControls from "../components/ManagementListControls";
import { API_URLS } from "../config/api";
import ImagePreviewModal from "../components/ImagePreviewModal";
import ConfirmationModal from "../components/ConfirmationModal";
import TicketReasonModal from "../components/TicketReasonModal";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import TicketsPage from "./TicketsPage";
import ReporterAccessRequests from "./ReporterAccessRequests";
import { CalendarDays, CircleCheck, Clock, ClipboardList, Wrench, ArrowRight } from "lucide-react";

const API = API_URLS.base;

function displayUrgency(urgency) {
  const labels = {
    Routine: "Not urgent",
    "Urgent or safety concern": "Urgent",
  };

  return labels[urgency] || urgency;
}

function SummaryCard({ label, value, description, tone, icon: Icon }) {
  return (
    <article className={`overview-stat-card${tone ? ` overview-stat-card--${tone}` : ""}`}>
      <div className="overview-stat-card-topline">
        <span>{label}</span>
        {Icon && <Icon className="overview-stat-icon" size={19} strokeWidth={1.8} aria-hidden="true" />}
      </div>
      <strong>{value}</strong>
      <small>{description}</small>
    </article>
  );
}

function ManagerPage({ token, view = "overview", user }) {
  const [reporters, setReporters] = useState(() => getSessionCache(token, "manager:reporters")?.data || []);
  const [repairers, setRepairers] = useState(() => getSessionCache(token, "manager:repairers")?.data || []);
  const [tickets, setTickets] = useState(() => getSessionCache(token, "tickets:manager")?.data || []);

  const [reporterName, setReporterName] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [repairerName, setRepairerName] = useState("");
  const [repairerEmail, setRepairerEmail] = useState("");

  const [ticketId, setTicketId] = useState("");
  const [repairerId, setRepairerId] = useState("");
  const [assignmentNotes, setAssignmentNotes] = useState("");
  const [newTicketSearch, setNewTicketSearch] = useState("");
  const [newTicketUrgency, setNewTicketUrgency] = useState("");
  const [reporterSearch, setReporterSearch] = useState("");
  const [reporterAccessFilter, setReporterAccessFilter] = useState("all");
  const [reporterRegistrationFilter, setReporterRegistrationFilter] = useState("all");
  const [repairerSearch, setRepairerSearch] = useState("");
  const [repairerAccessFilter, setRepairerAccessFilter] = useState("all");
  const [repairerRegistrationFilter, setRepairerRegistrationFilter] = useState("all");

  const [assignmentSelections, setAssignmentSelections] = useState({});
  const [assignmentNotesSelections, setAssignmentNotesSelections] = useState(
    {},
  );

  const [loading, setLoading] = useState(() => !(
    getSessionCache(token, "manager:reporters") &&
    getSessionCache(token, "manager:repairers") &&
    getSessionCache(token, "tickets:manager")
  ));
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [accessConfirmation, setAccessConfirmation] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const [previewImage, setPreviewImage] = useState(null);

  // Stores successful assignment details for the confirmation popup.
  const [assignmentConfirmation, setAssignmentConfirmation] = useState(null);
  const [decisionTicket, setDecisionTicket] = useState(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showToast(type, text) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ type, text });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }

  const loadData = useCallback(
    async ({ showLoading = true, force = false } = {}) => {
      const hasCachedData = Boolean(
        getSessionCache(token, "manager:reporters") &&
        getSessionCache(token, "manager:repairers") &&
        getSessionCache(token, "tickets:manager")
      );

      if (showLoading && !hasCachedData) setLoading(true);
      setError("");

      try {
        const headers = { Authorization: `Bearer ${token}` };

        const [reporterData, repairerData, ticketData] = await Promise.all([
          fetchSessionCache(token, "manager:reporters", async () => {
            const response = await fetch(`${API}/manager/reporters`, { headers });
            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.message || "Could not load reporters.");
            }
            return Array.isArray(data) ? data : [];
          }, { force }),
          fetchSessionCache(token, "manager:repairers", async () => {
            const response = await fetch(`${API}/manager/repairers`, { headers });
            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.message || "Could not load repairers.");
            }
            return Array.isArray(data) ? data : [];
          }, { force }),
          fetchSessionCache(token, "tickets:manager", async () => {
            const response = await fetch(`${API}/tickets`, { headers });
            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.message || "Could not load tickets.");
            }
            return Array.isArray(data) ? data : [];
          }, { force }),
        ]);

        setReporters(reporterData);
        setRepairers(repairerData);
        setTickets(ticketData);
      } catch (err) {
        setError(err.message || "Could not load management data.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadData({ showLoading: true }));

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadData({ showLoading: false, force: true });
      }
    };

    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadData]);

  function handleOpenImage(ticket) {
    if (!ticket.photoUrl) return;

    setPreviewImage({
      photoUrl: ticket.photoUrl,
      ticketNumber: ticket.ticketNumber,
    });
  }

  function handleCloseImage() {
    setPreviewImage(null);
  }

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

  // Close assignment confirmation using Escape.
  useEffect(() => {
    if (!assignmentConfirmation) return;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setAssignmentConfirmation(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [assignmentConfirmation]);

  async function handleAuthorize(event, role) {
    event.preventDefault();

    setError("");
    setMessage("");
    setSaving(true);

    const isReporter = role === "reporter";
    const name = isReporter ? reporterName : repairerName;
    const email = isReporter ? reporterEmail : repairerEmail;

    try {
      const response = await fetch(`${API}/manager/${role}s`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim().replace(/\s+/g, " "),
          email: email.trim().toLowerCase(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || `Could not authorize ${role}.`);
      }

      invalidateSessionCache(token, role === "reporter" ? "manager:reporters" : "manager:repairers");
      invalidateSessionCache(token, "announcements:recipients");
      setMessage(data.message || `${role} authorization saved successfully.`);

      if (isReporter) {
        setReporterName("");
        setReporterEmail("");
      } else {
        setRepairerName("");
        setRepairerEmail("");
      }

      await loadData({ showLoading: false, force: true });
    } catch (err) {
      setError(err.message || "Could not complete authorization.");
    } finally {
      setSaving(false);
    }
  }

  function requestAccessChange(record, role) {
    const action = record.isActive ? "revoke" : "reactivate";
    setAccessConfirmation({ record, role, action });
  }

  async function confirmAccessChange() {
    if (!accessConfirmation) return;

    const { record, role, action } = accessConfirmation;
    const key = `${role}-${record.id}`;

    setUpdatingId(key);
    setError("");
    setMessage("");

    try {
      let response;

      if (action === "revoke") {
        response = await fetch(`${API}/manager/${role}s/${record.id}/revoke`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        response = await fetch(`${API}/manager/${role}s`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: record.name,
            email: record.email,
          }),
        });
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || `Could not ${action} access.`);
      }

      invalidateSessionCache(token, role === "reporter" ? "manager:reporters" : "manager:repairers");
      invalidateSessionCache(token, "announcements:recipients");
      showToast(
        "success",
        record.name + "'s access " +
          (action === "revoke" ? "was revoked" : "was restored") +
          " successfully.",
      );

      await loadData({ showLoading: false, force: true });
    } catch (err) {
      showToast("error", err.message || "Could not update access.");
    } finally {
      setUpdatingId(null);
      setAccessConfirmation(null);
    }
  }

  // Assign or reassign a ticket, including optional manager instructions.
  async function submitAssignment(
    targetTicketId,
    targetRepairerId,
    notes = "",
  ) {
    if (!targetTicketId || !targetRepairerId) {
      setError("Please select a ticket and a repairer.");
      return false;
    }

    if (notes.length > 500) {
      setError("Assignment notes cannot exceed 500 characters.");
      return false;
    }

    setError("");
    setMessage("");
    setAssignmentConfirmation(null);
    setSaving(true);

    try {
      const response = await fetch(`${API}/tickets/${targetTicketId}/assign`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          repairerId: targetRepairerId,
          assignmentNotes: notes.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not assign ticket.");
      }

      const assignedTicket = data.ticket;

      if (!assignedTicket) {
        throw new Error(
          "Assignment response did not include ticket details. Please refresh and verify the assignment.",
        );
      }

      const assignedRepairer = assignedTicket.assignedRepairer;

      const repairerName =
        assignedRepairer && typeof assignedRepairer === "object"
          ? assignedRepairer.name
          : activeRepairers.find(
              (repairer) => repairer.registeredUser === targetRepairerId,
            )?.name;

      if (!repairerName || !assignedTicket.ticketNumber) {
        throw new Error(
          "Assignment succeeded, but confirmation details could not be retrieved. Please refresh and verify the assignment.",
        );
      }

      setAssignmentConfirmation({
        title: data.message?.toLowerCase().includes("reassigned")
          ? "Ticket Reassigned Successfully!"
          : "Repairer Assigned Successfully!",
        ticketNumber: assignedTicket.ticketNumber,
        repairerName,
        assignmentNotes: assignedTicket.assignmentNotes || "",
      });

      invalidateSessionCache(token, "tickets:manager");
      await loadData({ showLoading: false, force: true });

      return true;
    } catch (err) {
      setError(err.message || "Could not assign ticket.");
      return false;
    } finally {
      setSaving(false);
    }
  }


  async function handleRejectTicket(reason) {
    if (!decisionTicket) return;

    setUpdatingId(decisionTicket._id);
    try {
      const response = await fetch(`${API}/tickets/${decisionTicket._id}/reject`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to reject this ticket.");
      }

      setDecisionTicket(null);
      invalidateSessionCache(token, "tickets:manager");
      await loadData({ showLoading: false, force: true });
      showToast("success", data.message || "Ticket rejected.");
    } catch (decisionError) {
      showToast("error", decisionError.message || "Unable to reject this ticket.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleQuickAssign(targetTicketId) {
    const succeeded = await submitAssignment(
      targetTicketId,
      assignmentSelections[targetTicketId],
      assignmentNotesSelections[targetTicketId] || "",
    );

    if (succeeded) {
      setAssignmentSelections((previous) => {
        const updated = { ...previous };
        delete updated[targetTicketId];
        return updated;
      });

      setAssignmentNotesSelections((previous) => {
        const updated = { ...previous };
        delete updated[targetTicketId];
        return updated;
      });
    }
  }

  async function handleAssign(event) {
    event.preventDefault();

    const succeeded = await submitAssignment(
      ticketId,
      repairerId,
      assignmentNotes,
    );

    if (succeeded) {
      setTicketId("");
      setRepairerId("");
      setAssignmentNotes("");
    }
  }

  function handleAssignmentTicketChange(selectedTicketId) {
    setTicketId(selectedTicketId);

    const selectedTicket = tickets.find(
      (ticket) => ticket._id === selectedTicketId,
    );

    setAssignmentNotes(selectedTicket?.assignmentNotes || "");
  }

  const activeRepairers = repairers.filter(
    (repairer) =>
      repairer.isActive && repairer.registered && repairer.registeredUser,
  );

  const normalizedReporterSearch = reporterSearch.trim().toLocaleLowerCase();
  const filteredReporters = reporters.filter((reporter) => {
    if (reporterAccessFilter === "active" && !reporter.isActive) return false;
    if (reporterAccessFilter === "revoked" && reporter.isActive) return false;
    if (reporterRegistrationFilter === "registered" && !reporter.registered) return false;
    if (reporterRegistrationFilter === "not-registered" && reporter.registered) return false;
    if (!normalizedReporterSearch) return true;
    return [reporter.name, reporter.email].filter(Boolean).join(" ").toLocaleLowerCase().includes(normalizedReporterSearch);
  });

  const normalizedRepairerSearch = repairerSearch.trim().toLocaleLowerCase();
  const filteredRepairers = repairers.filter((repairer) => {
    if (repairerAccessFilter === "active" && !repairer.isActive) return false;
    if (repairerAccessFilter === "revoked" && repairer.isActive) return false;
    if (repairerRegistrationFilter === "registered" && !repairer.registered) return false;
    if (repairerRegistrationFilter === "not-registered" && repairer.registered) return false;
    if (!normalizedRepairerSearch) return true;
    return [repairer.name, repairer.email].filter(Boolean).join(" ").toLocaleLowerCase().includes(normalizedRepairerSearch);
  });

  const submittedTickets = tickets.filter(
    (ticket) => ticket.status === "Submitted",
  );

  const newUnassignedTickets = tickets
    .filter(
      (ticket) => ticket.status === "Submitted" && !ticket.assignedRepairer,
    )
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

  const normalizedNewTicketSearch = newTicketSearch.trim().toLocaleLowerCase();
  const filteredNewUnassignedTickets = newUnassignedTickets.filter((ticket) => {
    const urgency = displayUrgency(ticket.urgency);
    if (newTicketUrgency && urgency !== newTicketUrgency) return false;
    if (!normalizedNewTicketSearch) return true;

    return [
      ticket.ticketNumber,
      ticket.location,
      ticket.description,
      urgency,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalizedNewTicketSearch);
  });

  const inProgressTickets = tickets.filter(
    (ticket) => ticket.status === "In Progress",
  );

  const completedTickets = tickets.filter(
    (ticket) => ticket.status === "Work Completed",
  );

  const resolvedTickets = tickets.filter(
    (ticket) => ticket.status === "Resolved",
  );

  const activeTicketStatuses = ["Submitted", "In Progress", "Work Completed"];
  const urgentActiveTickets = tickets.filter(
    (ticket) =>
      activeTicketStatuses.includes(ticket.status) &&
      ["Urgent", "Urgent or safety concern"].includes(ticket.urgency),
  );

  const attentionTickets = tickets
    .filter(
      (ticket) =>
        activeTicketStatuses.includes(ticket.status) &&
        (
          ["Urgent", "Urgent or safety concern"].includes(ticket.urgency) ||
          ticket.priority === "High"
        ),
    )
    .sort((a, b) => {
      const urgencyScore = (ticket) =>
        ["Urgent", "Urgent or safety concern"].includes(ticket.urgency)
          ? 2
          : ticket.urgency === "Needs attention soon"
            ? 1
            : 0;
      const priorityScore = (ticket) =>
        ticket.priority === "High" ? 2 : ticket.priority === "Medium" ? 1 : 0;

      return (
        urgencyScore(b) - urgencyScore(a) ||
        priorityScore(b) - priorityScore(a) ||
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    });

  const recentlyUpdatedTickets = [...tickets]
    .sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt || 0).getTime() -
        new Date(a.updatedAt || a.createdAt || 0).getTime(),
    )
    .slice(0, 5);

  const overviewScreen = (
    <div className="manager-screen">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">MANAGER WORKSPACE</p>
          <DashboardGreeting
            name={user?.name}
            description="Here's a clear picture of maintenance across your facility."
          />
        </div>
      </div>

      {loading ? (
        <div className="empty-state"><LoadingSpinner label="Loading your dashboard" /></div>
      ) : (
        <>
          <div className="overview-stat-grid manager-overview-metrics">
            <SummaryCard
              label="Total tickets"
              icon={ClipboardList}
              value={tickets.length}
              description="All maintenance records"
            />
            <SummaryCard
              label="Awaiting assignment"
              icon={Clock}
              value={newUnassignedTickets.length}
              description="Submitted and not assigned"
            />
            <SummaryCard
              label="In progress"
              icon={Wrench}
              value={inProgressTickets.length}
              description="Currently being handled"
            />
            <SummaryCard
              label="Awaiting resolution"
              icon={CircleCheck}
              value={completedTickets.length}
              description="Work completed; your review is needed"
            />
          </div>

          <div className="manager-dashboard-top-grid">
            <DashboardStatusBreakdown
              title="Ticket status"
              description="A live breakdown of all maintenance tickets."
              total={tickets.length}
              items={[
                { label: "Submitted", value: submittedTickets.length, tone: "submitted" },
                { label: "In progress", value: inProgressTickets.length, tone: "in-progress" },
                { label: "Work completed", value: completedTickets.length, tone: "completed" },
                { label: "Resolved", value: resolvedTickets.length, tone: "resolved" },
              ]}
            />

            <section className="dashboard manager-access-panel">
              <div className="dashboard-heading">
                <div>
                  <h3>Facility access</h3>
                  <p className="section-description">
                    People currently authorized and registered.
                  </p>
                </div>
              </div>
              <div className="manager-access-stats">
                <div className="manager-access-stat">
                  <strong>{reporters.filter((item) => item.isActive).length}</strong>
                  <span>Active Reporter authorizations</span>
                  <Link to="/manager/reporters">Manage Reporters</Link>
                </div>
                <div className="manager-access-stat">
                  <strong>{activeRepairers.length}</strong>
                  <span>Registered active Repairers</span>
                  <Link to="/manager/repairers">Manage Repairers</Link>
                </div>
              </div>
            </section>
          </div>

          <div className="manager-dashboard-work-grid">
            <section className="dashboard overview-panel manager-attention-panel">
              <div className="dashboard-heading">
                <div>
                  <h3>Needs your attention</h3>
                  <p className="section-description">
                    Urgent and high-priority tickets that are still active.
                  </p>
                </div>
                <Link className="text-link" to="/manager/tickets">
                  View tickets
                </Link>
              </div>

              {attentionTickets.length === 0 ? (
                <p className="empty-state">
                  No urgent or high-priority active tickets need attention.
                </p>
              ) : (
                <div className="manager-attention-list">
                  {attentionTickets.slice(0, 4).map((ticket) => {
                    const assignedRepairer =
                      ticket.assignedRepairer && typeof ticket.assignedRepairer === "object"
                        ? ticket.assignedRepairer.name
                        : "";

                    return (
                      <article className="manager-attention-row" key={ticket._id}>
                        <div className="manager-attention-copy">
                          <div className="manager-attention-topline">
                            <strong>{ticket.ticketNumber}</strong>
                            {["Urgent", "Urgent or safety concern"].includes(ticket.urgency) && (
                              <span className="manager-attention-tag urgent">Urgent</span>
                            )}
                            {ticket.priority === "High" && (
                              <span className="manager-attention-tag high-priority">High priority</span>
                            )}
                          </div>
                          <p>{ticket.location}</p>
                          <small>
                            {ticket.status} · {assignedRepairer || "Awaiting assignment"}
                          </small>
                        </div>
                        <Link
                          className="manager-attention-link"
                          to="/manager/tickets"
                          aria-label={`Review ${ticket.ticketNumber}`}
                        >
                          Review
                        </Link>
                      </article>
                    );
                  })}
                </div>
              )}
              <p className="manager-attention-summary">
                {urgentActiveTickets.length} urgent active{" "}
                {urgentActiveTickets.length === 1 ? "ticket" : "tickets"}.
              </p>
            </section>

            <section className="dashboard overview-panel manager-recent-panel">
              <div className="dashboard-heading">
                <div>
                  <h3>Recently updated</h3>
                  <p className="section-description">
                    The latest changes to maintenance records.
                  </p>
                </div>
                <Link className="text-link" to="/manager/tickets">
                  View all
                </Link>
              </div>

              {recentlyUpdatedTickets.length === 0 ? (
                <p className="empty-state">No maintenance tickets have been submitted yet.</p>
              ) : (
                <div className="dashboard-recent-list">
                  {recentlyUpdatedTickets.map((ticket) => {
                    const updatedAt = new Date(ticket.updatedAt || ticket.createdAt || "");
                    const updatedLabel = Number.isNaN(updatedAt.getTime())
                      ? "Recently updated"
                      : updatedAt.toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                        });

                    return (
                      <Link
                        className="dashboard-recent-row"
                        key={ticket._id}
                        to="/manager/tickets"
                        state={{ highlightTicketId: ticket._id }}
                      >
                        <span className="dashboard-recent-copy">
                          <strong>{ticket.ticketNumber}</strong>
                          <span>{ticket.location}</span>
                          <small>Updated {updatedLabel}</small>
                        </span>
                        <span className="status">{ticket.status}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <section className="manager-dashboard-actions">
            <div className="dashboard-heading">
              <div>
                <h3>Quick actions</h3>
                <p className="section-description">
                  Jump straight to common Manager tasks.
                </p>
              </div>
            </div>
            <div className="overview-shortcuts">
              <Link to="/manager/new-tickets" className="shortcut-card">
                <span className="shortcut-icon">⌁</span>
                <strong>Assign a ticket</strong>
                <span>Review new reports and assign a Repairer.</span>
              </Link>
              <Link to="/manager/tickets" className="shortcut-card">
                <span className="shortcut-icon">▤</span>
                <strong>Manage tickets</strong>
                <span>Review assignments and maintenance progress.</span>
              </Link>
              <Link to="/reports" className="shortcut-card">
                <span className="shortcut-icon">▥</span>
                <strong>View reports</strong>
                <span>Explore maintenance records and reports.</span>
              </Link>
            </div>
          </section>
        </>
      )}
    </div>
  );

  const newTicketsScreen = (
    <div className="manager-screen">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">INCOMING MAINTENANCE REPORTS</p>
          <h2>New &amp; Unassigned Tickets</h2>
          <p className="section-description">
            Review new submissions and assign them to an active repairer.
          </p>
        </div>

        <span className="new-ticket-count">
          {newUnassignedTickets.length}{" "}
          {newUnassignedTickets.length === 1 ? "New ticket" : "New tickets"}
        </span>
      </div>

      <p className="auto-refresh-note">
        <span className="live-indicator" />
        This screen refreshes automatically every 60 seconds.
      </p>

      {!loading && newUnassignedTickets.length > 0 && (
        <TicketListControls
          searchValue={newTicketSearch}
          onSearchChange={setNewTicketSearch}
          urgencyValue={newTicketUrgency}
          onUrgencyChange={setNewTicketUrgency}
          resultCount={filteredNewUnassignedTickets.length}
          totalCount={newUnassignedTickets.length}
          searchPlaceholder="Ticket number, location or issue description"
        />
      )}

      {loading ? (
        <div className="empty-state"><LoadingSpinner label="Loading new maintenance tickets" /></div>
      ) : newUnassignedTickets.length === 0 ? (
        <div className="dashboard new-tickets-empty">
          <h3>You're all caught up!</h3>
          <p>There are currently no new unassigned maintenance tickets.</p>
        </div>
      ) : filteredNewUnassignedTickets.length === 0 ? (
        <div className="dashboard new-tickets-empty">
          <h3>No matching tickets</h3>
          <p>Try changing your search or urgency filter.</p>
        </div>
      ) : (
        <div className="new-ticket-list">
          {filteredNewUnassignedTickets.map((ticket) => (
            <article className="new-ticket-card" key={ticket._id}>
              <div className="ticket-heading">
                <strong>{ticket.ticketNumber}</strong>
                <span className="status">{ticket.status}</span>
              </div>

              <div className="ticket-card-title">
                <h3>{ticket.location}</h3>
              </div>
              <p className="ticket-card-description">{ticket.description}</p>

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
                  <span className="ticket-card-meta-label">Priority</span>
                  <strong>{ticket.priority || "Not assigned"}</strong>
                </div>
              </div>

              <small className="ticket-timestamp">
                <CalendarDays size={14} strokeWidth={1.9} aria-hidden="true" />
                <span>Submitted: {new Date(ticket.createdAt).toLocaleString()}</span>
              </small>

              {activeRepairers.length > 0 ? (
                <div className="quick-assignment">
                  <label htmlFor={`quick-repairer-${ticket._id}`}>
                    Assign to repairer
                  </label>

                  <FacilitySelect
                    id={`quick-repairer-${ticket._id}`}
                    value={assignmentSelections[ticket._id] || ""}
                    onChange={(event) =>
                      setAssignmentSelections((previous) => ({
                        ...previous,
                        [ticket._id]: event.target.value,
                      }))
                    }
                  >
                    <option value="">Select a repairer</option>

                    {activeRepairers.map((repairer) => (
                      <option key={repairer.id} value={repairer.registeredUser}>
                        {repairer.name}
                      </option>
                    ))}
                  </FacilitySelect>

                  <label htmlFor={`quick-notes-${ticket._id}`}>
                    Instructions for repairer (optional)
                  </label>

                  <textarea
                    id={`quick-notes-${ticket._id}`}
                    value={assignmentNotesSelections[ticket._id] || ""}
                    onChange={(event) =>
                      setAssignmentNotesSelections((previous) => ({
                        ...previous,
                        [ticket._id]: event.target.value,
                      }))
                    }
                    placeholder="Add instructions for the assigned repairer..."
                    maxLength={500}
                    rows={3}
                  />

                  <small>
                    {(assignmentNotesSelections[ticket._id] || "").length}/500
                    characters
                  </small>

                  <button
                    type="button"
                    onClick={() => handleQuickAssign(ticket._id)}
                    disabled={saving || !assignmentSelections[ticket._id]}
                  >
                    {saving ? "Assigning..." : "Assign Ticket"}
                  </button>
                </div>
              ) : (
                <p className="assignment-unavailable">
                  No active registered repairers are available.
                </p>
              )}

              {!ticket.hasBeenAssigned && (
                <div className="ticket-decision-actions">
                  <button
                    type="button"
                    className="ticket-decision-danger"
                    onClick={() => setDecisionTicket(ticket)}
                    disabled={Boolean(updatingId)}
                  >
                    Reject Ticket
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );

  const ticketsScreen = (
    <div className="manager-screen">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">MAINTENANCE RECORDS</p>
          <h2>All Maintenance Tickets</h2>
          <p className="section-description">
            Review all reports and manage ticket assignments.
          </p>
        </div>
      </div>

      <section className="form-section">
        <h3>Assign or reassign a ticket</h3>
        <p className="section-description">
          Select a submitted ticket, choose a repairer and provide optional
          assignment instructions.
        </p>

        {activeRepairers.length === 0 ? (
          <p className="empty-state">
            No registered active repairers are available.
          </p>
        ) : submittedTickets.length === 0 ? (
          <p className="empty-state">
            There are no submitted tickets available for assignment.
          </p>
        ) : (
          <form onSubmit={handleAssign}>
            <label htmlFor="assignment-ticket">Select maintenance ticket</label>

            <FacilitySelect
              id="assignment-ticket"
              value={ticketId}
              onChange={(event) =>
                handleAssignmentTicketChange(event.target.value)
              }
              required
            >
              <option value="">Choose a ticket</option>

              {submittedTickets.map((ticket) => (
                <option key={ticket._id} value={ticket._id}>
                  {ticket.ticketNumber} — {ticket.location}
                  {ticket.assignedRepairer
                    ? ` (Assigned to ${ticket.assignedRepairer.name})`
                    : " (Unassigned)"}
                </option>
              ))}
            </FacilitySelect>

            <label htmlFor="assignment-repairer">Assign to repairer</label>

            <FacilitySelect
              id="assignment-repairer"
              value={repairerId}
              onChange={(event) => setRepairerId(event.target.value)}
              required
            >
              <option value="">Choose a repairer</option>

              {activeRepairers.map((repairer) => (
                <option key={repairer.id} value={repairer.registeredUser}>
                  {repairer.name}
                </option>
              ))}
            </FacilitySelect>

            <label htmlFor="assignment-notes">
              Instructions for repairer (optional)
            </label>

            <textarea
              id="assignment-notes"
              value={assignmentNotes}
              onChange={(event) => setAssignmentNotes(event.target.value)}
              placeholder="Add instructions, access information or specific areas to inspect..."
              maxLength={500}
              rows={4}
            />

            <small>{assignmentNotes.length}/500 characters</small>

            <button type="submit" disabled={saving || loading}>
              {saving ? "Assigning..." : "Assign / Reassign Ticket"}
            </button>
          </form>
        )}
      </section>

      <TicketsPage token={token} title="All Maintenance Tickets" />
    </div>
  );

  const reportersScreen = (
    <div className="manager-screen">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">ACCESS CONTROL</p>
          <h2>Manage Reporters</h2>
          <p className="section-description">
            Review access requests and manage people authorised to submit
            maintenance reports.
          </p>
        </div>

        <span className="record-count">
          {reporters.length} {reporters.length === 1 ? "record" : "records"}
        </span>
      </div>

      {/* NEW REPORTER APPROVAL SYSTEM */}
      <ReporterAccessRequests token={token} onUpdated={() => loadData({ showLoading: false, force: true })} />

      {/* EXISTING REPORTER AUTHORIZATION RECORDS */}
      <section className="dashboard">
        <div className="dashboard-heading">
          <div>
            <h3>Reporter Records</h3>
            <p className="section-description">
              View existing Reporter accounts and manage their access.
            </p>
          </div>

          
        </div>

        {!loading && reporters.length > 0 && (
          <ManagementListControls
            searchValue={reporterSearch}
            onSearchChange={setReporterSearch}
            searchLabel="Search Reporters"
            searchPlaceholder="Name or email address"
            resultCount={filteredReporters.length}
            totalCount={reporters.length}
            filters={[
              { key: "reporter-access", label: "Access", value: reporterAccessFilter, onChange: setReporterAccessFilter, options: [
                { value: "all", label: "All access" }, { value: "active", label: "Active" }, { value: "revoked", label: "Revoked" },
              ] },
              { key: "reporter-registration", label: "Registration", value: reporterRegistrationFilter, onChange: setReporterRegistrationFilter, options: [
                { value: "all", label: "All registration" }, { value: "registered", label: "Registered" }, { value: "not-registered", label: "Not registered" },
              ] },
            ]}
          />
        )}

        {loading ? (
          <div className="empty-state"><LoadingSpinner label="Loading reporters" /></div>
        ) : reporters.length === 0 ? (
          <p className="empty-state">
            No Reporter accounts or authorisation records found.
          </p>
        ) : filteredReporters.length === 0 ? (
          <p className="empty-state">No Reporter records match your search and filters.</p>
        ) : (
          <div className="reporter-list">
            {filteredReporters.map((reporter) => (
              <article className="reporter-row" key={reporter.id}>
                <div className="reporter-info">
                  <h3>{reporter.name}</h3>
                  <p>{reporter.email}</p>

                  <div className="reporter-meta">
                    <span>
                      {reporter.registered ? "Registered" : "Not registered"}
                    </span>

                    <span
                      className={
                        reporter.isActive
                          ? "reporter-status active"
                          : "reporter-status revoked"
                      }
                    >
                      {reporter.isActive ? "Access active" : "Access revoked"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className={
                    reporter.isActive ? "revoke-button" : "reactivate-button"
                  }
                  disabled={updatingId === `reporter-${reporter.id}`}
                  onClick={() => requestAccessChange(reporter, "reporter")}
                >
                  {updatingId === `reporter-${reporter.id}`
                    ? "Updating..."
                    : reporter.isActive
                      ? "Revoke Access"
                      : "Reactivate Access"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  const repairersScreen = (
    <div className="manager-screen">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">MAINTENANCE TEAM</p>
          <h2>Manage Repairers</h2>
          <p className="section-description">
            Authorize maintenance personnel to register and receive assigned
            jobs. Their authorized names are visible to reporters.
          </p>
        </div>

        <span className="record-count">
          {repairers.length} {repairers.length === 1 ? "record" : "records"}
        </span>
      </div>

      <section className="form-section">
        <h3>Authorize a repairer</h3>

        <form onSubmit={(event) => handleAuthorize(event, "repairer")}>
          <label htmlFor="repairer-name">Repairer's full name</label>

          <input
            id="repairer-name"
            value={repairerName}
            onChange={(event) => setRepairerName(event.target.value)}
            placeholder="Enter the repairer's full name"
            maxLength={100}
            required
          />

          <label htmlFor="repairer-email">Repairer email</label>

          <input
            id="repairer-email"
            type="email"
            value={repairerEmail}
            onChange={(event) => setRepairerEmail(event.target.value)}
            placeholder="repairer@example.com"
            required
          />

          <button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Authorize Repairer"}
          </button>
        </form>
      </section>

      <section className="dashboard">
        <div className="dashboard-heading">
          <div>
            <h3>Repairer Records</h3>
            <p className="section-description">
              View registration status and manage repairer access.
            </p>
          </div>
        </div>

        {!loading && repairers.length > 0 && (
          <ManagementListControls
            searchValue={repairerSearch}
            onSearchChange={setRepairerSearch}
            searchLabel="Search Repairers"
            searchPlaceholder="Name or email address"
            resultCount={filteredRepairers.length}
            totalCount={repairers.length}
            filters={[
              { key: "repairer-access", label: "Access", value: repairerAccessFilter, onChange: setRepairerAccessFilter, options: [
                { value: "all", label: "All access" }, { value: "active", label: "Active" }, { value: "revoked", label: "Revoked" },
              ] },
              { key: "repairer-registration", label: "Registration", value: repairerRegistrationFilter, onChange: setRepairerRegistrationFilter, options: [
                { value: "all", label: "All registration" }, { value: "registered", label: "Registered" }, { value: "not-registered", label: "Not registered" },
              ] },
            ]}
          />
        )}

        {loading ? (
          <div className="empty-state"><LoadingSpinner label="Loading repairers" /></div>
        ) : repairers.length === 0 ? (
          <p className="empty-state">No repairers have been authorized yet.</p>
        ) : filteredRepairers.length === 0 ? (
          <p className="empty-state">No Repairer records match your search and filters.</p>
        ) : (
          <div className="reporter-list">
            {filteredRepairers.map((repairer) => (
              <article className="reporter-row" key={repairer.id}>
                <div className="reporter-info">
                  <h3>{repairer.name}</h3>
                  <p>{repairer.email}</p>

                  <div className="reporter-meta">
                    <span>
                      {repairer.registered ? "Registered" : "Not registered"}
                    </span>

                    <span
                      className={
                        repairer.isActive
                          ? "reporter-status active"
                          : "reporter-status revoked"
                      }
                    >
                      {repairer.isActive ? "Access active" : "Access revoked"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className={
                    repairer.isActive ? "revoke-button" : "reactivate-button"
                  }
                  disabled={updatingId === `repairer-${repairer.id}`}
                  onClick={() => requestAccessChange(repairer, "repairer")}
                >
                  {updatingId === `repairer-${repairer.id}`
                    ? "Updating..."
                    : repairer.isActive
                      ? "Revoke Access"
                      : "Reactivate Access"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  const screens = {
    overview: overviewScreen,
    "new-tickets": newTicketsScreen,
    tickets: ticketsScreen,
    reporters: reportersScreen,
    repairers: repairersScreen,
  };

  return (
    <div className="manager-page">
      {toast && (
        <div
          className={`profile-toast ${toast.type}`}
          role={toast.type === "error" ? "alert" : "status"}
          aria-live={toast.type === "error" ? "assertive" : "polite"}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            className="profile-toast-close"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {message && (
        <p className="success-message action-success-toast" role="status">
          {message}
        </p>
      )}

      {screens[view] || overviewScreen}

      {/* ASSIGNMENT CONFIRMATION */}
      {assignmentConfirmation && (
        <div
          role="presentation"
          onClick={() => setAssignmentConfirmation(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2000,
            backgroundColor: "rgba(15, 23, 42, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
            backdropFilter: "blur(5px)",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-success-title"
            aria-describedby="assignment-success-description"
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "480px",
              backgroundColor: "#ffffff",
              borderRadius: "20px",
              padding: "32px 26px",
              textAlign: "center",
              boxShadow: "0 25px 70px rgba(0,0,0,0.3)",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setAssignmentConfirmation(null)}
              aria-label="Close assignment confirmation"
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                border: "none",
                background: "#f1f5f9",
                color: "#475569",
                width: "34px",
                height: "34px",
                borderRadius: "50%",
                cursor: "pointer",
                fontSize: "20px",
              }}
            >
              ×
            </button>

            <div
              style={{
                width: "76px",
                height: "76px",
                borderRadius: "50%",
                backgroundColor: "#dcfce7",
                color: "#15803d",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 20px",
                fontSize: "42px",
                fontWeight: 700,
              }}
            >
              ✓
            </div>

            <p
              style={{
                color: "#15803d",
                fontSize: "12px",
                fontWeight: 800,
                letterSpacing: "1.5px",
                marginBottom: "10px",
              }}
            >
              ASSIGNMENT CONFIRMED
            </p>

            <h2
              id="assignment-success-title"
              style={{
                color: "#0f172a",
                fontSize: "25px",
                fontWeight: 800,
                margin: "0 0 12px",
              }}
            >
              {assignmentConfirmation.title}
            </h2>

            <p
              id="assignment-success-description"
              style={{
                color: "#64748b",
                fontSize: "14px",
                lineHeight: 1.7,
                marginBottom: "24px",
              }}
            >
              The maintenance assignment has been successfully saved in
              FacilityFix.
            </p>

            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "13px",
                padding: "18px",
                marginBottom: "18px",
                textAlign: "left",
              }}
            >
              <p
                style={{
                  color: "#64748b",
                  fontSize: "11px",
                  fontWeight: 700,
                  marginBottom: "7px",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                }}
              >
                Ticket Reference
              </p>

              <strong
                style={{
                  display: "block",
                  color: "#ea580c",
                  fontSize: "23px",
                  fontWeight: 800,
                  marginBottom: "18px",
                  overflowWrap: "anywhere",
                }}
              >
                {assignmentConfirmation.ticketNumber}
              </strong>

              <p
                style={{
                  color: "#64748b",
                  fontSize: "11px",
                  fontWeight: 700,
                  marginBottom: "5px",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                }}
              >
                Assigned Repairer
              </p>

              <strong
                style={{
                  display: "block",
                  color: "#0f172a",
                  fontSize: "16px",
                  marginBottom: "18px",
                }}
              >
                {assignmentConfirmation.repairerName}
              </strong>

              <p
                style={{
                  color: "#64748b",
                  fontSize: "11px",
                  fontWeight: 700,
                  marginBottom: "6px",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                }}
              >
                Assignment Instructions
              </p>

              <p
                style={{
                  color: "#334155",
                  fontSize: "13px",
                  lineHeight: 1.6,
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                {assignmentConfirmation.assignmentNotes.trim()
                  ? assignmentConfirmation.assignmentNotes
                  : "No additional instructions were provided."}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setAssignmentConfirmation(null)}
              style={{
                display: "block",
                width: "100%",
                padding: "14px 18px",
                border: "none",
                borderRadius: "10px",
                backgroundColor: "#ea580c",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {decisionTicket && (
        <TicketReasonModal
        open={true}
        ticketNumber={decisionTicket?.ticketNumber || ""}
        title="Reject this ticket?"
        description="Use this when the submitted report is invalid, duplicated or outside the facility's responsibility. The Reporter will be notified and the reason will remain in the ticket records."
        confirmLabel="Reject Ticket"
        isLoading={Boolean(updatingId)}
        onConfirm={handleRejectTicket}
        onCancel={() => setDecisionTicket(null)}
        />
      )}

      <ConfirmationModal
        open={Boolean(accessConfirmation)}
        title={
          accessConfirmation?.action === "revoke"
            ? `Revoke ${accessConfirmation.record.name}'s access?`
            : `Reactivate ${accessConfirmation?.record.name || "this user's"} access?`
        }
        description={
          accessConfirmation?.action === "revoke"
            ? `This will prevent ${accessConfirmation.record.name} from signing in to FacilityFix until access is restored.`
            : `This will restore ${accessConfirmation?.record.name || "the user"}'s authorization to use FacilityFix.`
        }
        confirmLabel={accessConfirmation?.action === "revoke" ? "Yes, revoke access" : "Yes, reactivate"}
        cancelLabel="No, cancel"
        onConfirm={confirmAccessChange}
        onCancel={() => setAccessConfirmation(null)}
        isLoading={Boolean(updatingId)}
        variant={accessConfirmation?.action === "revoke" ? "danger" : "primary"}
      />

      <ImagePreviewModal key={previewImage?.ticketNumber || "closed"} image={previewImage} onClose={handleCloseImage} />
    </div>
  );
}

export default ManagerPage;
