import FacilitySelect from "../components/FacilitySelect";
import { API_URLS } from "../config/api";
import { useEffect, useMemo, useState } from "react";

const REPORTS_API = `${API_URLS.base}/reports`;

const initialFilters = {
  category: "ticket-history",
  from: "",
  to: "",
  status: "",
  urgency: "",
  floorId: "",
  spaceId: "",
  reporterId: "",
  repairerId: "",
};

const reportFilterKeys = {
  "ticket-history": ["from", "to", "status", "urgency", "reporterId", "repairerId"],
  "maintenance-trends": ["from", "to"],
  "repairer-workload": ["from", "to", "repairerId"],
  "location-reports": ["from", "to", "floorId", "spaceId"],
};

function queryString(filters) {
  const params = new URLSearchParams();
  const category = filters.category || "ticket-history";
  params.set("category", category);

  (reportFilterKeys[category] || ["from", "to"]).forEach((key) => {
    if (filters[key]) params.set(key, filters[key]);
  });

  return params.toString();
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

function ReportTable({ columns, rows, emptyText }) {
  if (!rows?.length) return <p className="empty-state">{emptyText}</p>;

  return (
    <div className="reports-table-wrap">
      <table className="reports-table">
        <thead>
          <tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id || row.ticketNumber || row.repairerId || row.location || row.month || index}>
              {columns.map((column) => (
                <td key={column.key}>{column.render ? column.render(row) : (row[column.key] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportBarList({ title, description, items, emptyText, limit = 8 }) {
  const visibleItems = items.slice(0, limit);
  const maximum = Math.max(1, ...visibleItems.map((item) => Number(item.value) || 0));

  return (
    <section className="dashboard reports-chart-panel">
      <div className="dashboard-heading">
        <div>
          <h3>{title}</h3>
          <p className="section-description">{description}</p>
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <p className="empty-state">{emptyText}</p>
      ) : (
        <div className="reports-bar-list">
          {visibleItems.map((item) => {
            const value = Number(item.value) || 0;
            const percentage = Math.round((value / maximum) * 100);

            return (
              <div className="reports-bar-item" key={item.label}>
                <div className="reports-bar-heading">
                  <span>{item.label}</span>
                  <strong>{value.toLocaleString()}</strong>
                </div>
                <div className="reports-bar-track" aria-hidden="true">
                  <span
                    className={`reports-bar-fill reports-bar-fill--${item.tone || "default"}`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ReportsPage({ token, user }) {
  const isManager = user?.role === "manager";
  const [filters, setFilters] = useState(initialFilters);
  const [report, setReport] = useState(null);
  const [facility, setFacility] = useState(null);
  const [reporters, setReporters] = useState([]);
  const [repairers, setRepairers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const spaces = useMemo(() => {
    if (!facility?.floors) return [];
    const selectedFloor = filters.floorId;
    return facility.floors
      .filter((floor) => !selectedFloor || floor.id === selectedFloor)
      .flatMap((floor) => (floor.spaces || []).map((space) => ({
        ...space,
        floorName: floor.name,
      })));
  }, [facility, filters.floorId]);

  async function loadReport(nextFilters = filters) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${REPORTS_API}?${queryString(nextFilters)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Unable to load reports.");
      setReport(data);
    } catch (err) {
      setError(err.message || "Unable to load reports.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function loadSupportingFilters() {
      const requests = [
        fetch(API_URLS.facility, { headers: { Authorization: `Bearer ${token}` } })
          .then(async (response) => response.ok ? response.json() : null)
          .catch(() => null),
      ];

      if (isManager) {
        requests.push(
          fetch(`${API_URLS.base}/manager/reporters`, { headers: { Authorization: `Bearer ${token}` } })
            .then(async (response) => response.ok ? response.json() : [])
            .catch(() => []),
          fetch(`${API_URLS.base}/manager/repairers`, { headers: { Authorization: `Bearer ${token}` } })
            .then(async (response) => response.ok ? response.json() : [])
            .catch(() => []),
        );
      }

      const [facilityData, reporterData = [], repairerData = []] = await Promise.all(requests);
      if (!active) return;
      setFacility(facilityData?.facility || null);
      setReporters(Array.isArray(reporterData) ? reporterData : []);
      setRepairers(Array.isArray(repairerData) ? repairerData : []);
    }

    void Promise.resolve().then(() => {
      if (!active) return;
      loadSupportingFilters();
      loadReport(initialFilters);
    });

    return () => { active = false; };
    // The first report is loaded when this page opens for the current session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.role]);

  function updateFilter(name, value) {
    setFilters((current) => ({
      ...current,
      [name]: value,
      ...(name === "floorId" ? { spaceId: "" } : {}),
    }));
  }

  function updateCategory(category) {
    setFilters((current) => ({
      ...initialFilters,
      category,
      from: current.from,
      to: current.to,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    await loadReport(filters);
  }

  async function handleCsvExport() {
    setExporting(true);
    setError("");
    try {
      const response = await fetch(`${REPORTS_API}/export.csv?${queryString(filters)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "Unable to export this report.");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `facilityfix-${filters.category}-report.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Unable to export this report.");
    } finally {
      setExporting(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  const category = report?.category || filters.category;
  const tickets = report?.tickets || [];

  const historyStatusItems = [
    { label: "Submitted", value: tickets.filter((ticket) => ticket.status === "Submitted").length, tone: "submitted" },
    { label: "In progress", value: tickets.filter((ticket) => ticket.status === "In Progress").length, tone: "progress" },
    { label: "Work completed", value: tickets.filter((ticket) => ticket.status === "Work Completed").length, tone: "completed" },
    { label: "Resolved", value: tickets.filter((ticket) => ticket.status === "Resolved").length, tone: "resolved" },
    { label: "Rejected", value: tickets.filter((ticket) => ticket.status === "Rejected").length, tone: "rejected" },
    { label: "Cancelled", value: tickets.filter((ticket) => ticket.status === "Cancelled").length, tone: "cancelled" },
  ];

  const historyUrgencyItems = [
    { label: "Not urgent", value: tickets.filter((ticket) => ticket.urgency === "Not urgent").length, tone: "default" },
    { label: "Needs attention soon", value: tickets.filter((ticket) => ticket.urgency === "Needs attention soon").length, tone: "progress" },
    { label: "Urgent", value: tickets.filter((ticket) => ticket.urgency === "Urgent").length, tone: "rejected" },
  ];

  const trendData = report?.data || {};
  const ticketColumns = [
    { key: "ticketNumber", label: "Ticket" },
    { key: "createdAt", label: "Date created", render: (row) => formatDate(row.createdAt) },
    { key: "status", label: "Status" },
    { key: "urgency", label: "Urgency" },
    { key: "location", label: "Location" },
    ...(isManager ? [
      { key: "reporterName", label: "Reporter" },
      { key: "assignedRepairerName", label: "Assigned repairer" },
    ] : []),
  ];

  const categoryOptions = isManager
    ? [
        ["ticket-history", "Ticket history"],
        ["maintenance-trends", "Maintenance trends"],
        ["repairer-workload", "Repairer workload"],
        ["location-reports", "Location reports"],
      ]
    : [["ticket-history", user?.role === "repairer" ? "My assigned work history" : "My ticket history"]];

  return (
    <div className="manager-screen reports-screen">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">{isManager ? "FACILITY MANAGEMENT" : user?.role === "repairer" ? "REPAIRER WORKSPACE" : "REPORTER WORKSPACE"}</p>
          <h2>Reports &amp; Analytics</h2>
          <p className="section-description">
            {isManager
              ? "Review maintenance activity, repairer workload and facility locations."
              : user?.role === "repairer"
                ? "Review the maintenance jobs assigned to your account, including recorded assignment history."
                : "Review the maintenance tickets you have submitted."}
          </p>
        </div>
        <div className="reports-actions reports-no-print">
          
          <button type="button" onClick={handleCsvExport} disabled={!report || exporting}>
            {exporting ? "Preparing..." : "Export CSV"}
          </button>
          <button type="button" className="reports-print-button" onClick={handlePrint} disabled={!report}>
            Print / Save PDF
          </button>
        </div>
      </div>

      <form className="reports-filters reports-no-print" onSubmit={handleSubmit}>
        <div className="reports-filter-grid">
          <label>
            Report
            <FacilitySelect value={filters.category} onChange={(event) => updateCategory(event.target.value)}>
              {categoryOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </FacilitySelect>
          </label>
          <label>
            From
            <input type="date" value={filters.from} onChange={(event) => updateFilter("from", event.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={filters.to} onChange={(event) => updateFilter("to", event.target.value)} />
          </label>
          {filters.category === "ticket-history" && (
            <>
              <label>
                Status
                <FacilitySelect value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
                  <option value="">All statuses</option>
                  {["Submitted", "In Progress", "Work Completed", "Resolved", "Rejected", "Cancelled"].map((value) => <option key={value}>{value}</option>)}
                </FacilitySelect>
              </label>
              <label>
                Urgency
                <FacilitySelect value={filters.urgency} onChange={(event) => updateFilter("urgency", event.target.value)}>
                  <option value="">All urgency levels</option>
                  {["Not urgent", "Needs attention soon", "Urgent"].map((value) => <option key={value}>{value}</option>)}
                </FacilitySelect>
              </label>
              {isManager && (
                <>
                  <label>
                    Reporter
                    <FacilitySelect value={filters.reporterId} onChange={(event) => updateFilter("reporterId", event.target.value)}>
                      <option value="">All reporters</option>
                      {reporters.filter((reporter) => reporter.registered && reporter.registeredUser).map((reporter) => <option value={reporter.registeredUser} key={reporter.id}>{reporter.name}</option>)}
                    </FacilitySelect>
                  </label>
                  <label>
                    Repairer
                    <FacilitySelect value={filters.repairerId} onChange={(event) => updateFilter("repairerId", event.target.value)}>
                      <option value="">All repairers</option>
                      {repairers.filter((repairer) => repairer.registered && repairer.registeredUser).map((repairer) => <option value={repairer.registeredUser} key={repairer.id}>{repairer.name}</option>)}
                    </FacilitySelect>
                  </label>
                </>
              )}
            </>
          )}
          {filters.category === "repairer-workload" && isManager && (
            <label>
              Repairer
              <FacilitySelect value={filters.repairerId} onChange={(event) => updateFilter("repairerId", event.target.value)}>
                <option value="">All repairers</option>
                {repairers.filter((repairer) => repairer.registered && repairer.registeredUser).map((repairer) => <option value={repairer.registeredUser} key={repairer.id}>{repairer.name}</option>)}
              </FacilitySelect>
            </label>
          )}
          {filters.category === "location-reports" && (
            <>
              <label>
                Floor
                <FacilitySelect value={filters.floorId} onChange={(event) => updateFilter("floorId", event.target.value)}>
                  <option value="">All floors</option>
                  {(facility?.floors || []).map((floor) => <option value={floor.id} key={floor.id}>{floor.name}</option>)}
                </FacilitySelect>
              </label>
              <label>
                Space
                <FacilitySelect value={filters.spaceId} onChange={(event) => updateFilter("spaceId", event.target.value)}>
                  <option value="">All spaces</option>
                  {spaces.map((space) => <option value={space.id} key={space.id}>{space.floorName} · {space.name}</option>)}
                </FacilitySelect>
              </label>
            </>
          )}
        </div>
        <div className="reports-filter-actions">
          <button type="submit" disabled={loading}>{loading ? "Applying..." : "Apply filters"}</button>
          <button
            className="refresh-button"
            type="button"
            onClick={() => {
              setFilters(initialFilters);
              loadReport(initialFilters);
            }}
            disabled={loading}
          >
            Clear filters
          </button>
        </div>
      </form>

      {error && <p className="error-message" role="alert">{error}</p>}
      {report?.truncated && (
        <p className="reports-note">This report contains more than {report.returned.toLocaleString()} records. Narrow the date range or filters to view a smaller result set.</p>
      )}

      {loading && !report ? (
        <p className="empty-state">Loading report...</p>
      ) : report ? (
        <>
          <section className="reports-summary-grid">
            <article className="reports-summary-card">
              <span>Matching tickets</span>
              <strong>{report.total.toLocaleString()}</strong>
            </article>
            <article className="reports-summary-card">
              <span>Included in this report</span>
              <strong>{report.returned.toLocaleString()}</strong>
            </article>
            <article className="reports-summary-card">
              <span>Report generated</span>
              <strong className="reports-date-value">{formatDate(report.generatedAt)}</strong>
            </article>
            <article className="reports-summary-card">
              <span>Reporting period</span>
              <strong className="reports-date-value">
                {report.filters?.from || report.filters?.to
                  ? `${report.filters?.from || "Beginning"} – ${report.filters?.to || "Present"}`
                  : "All available dates"}
              </strong>
            </article>
          </section>

          {category === "ticket-history" && (
            <>
              <div className="reports-chart-grid">
                <ReportBarList
                  title="Tickets by status"
                  description={report.truncated
                    ? "Status distribution across the records included in this report."
                    : "How the matching tickets are progressing."}
                  items={historyStatusItems}
                  emptyText="No matching ticket records."
                />
                <ReportBarList
                  title="Tickets by urgency"
                  description="Urgency levels across the matching ticket records."
                  items={historyUrgencyItems}
                  emptyText="No matching ticket records."
                />
              </div>
              <section className="dashboard reports-panel">
              <div className="dashboard-heading">
                <div>
                  <h3>Ticket history</h3>
                  <p className="section-description">Ticket records and the recorded lifecycle events available for each ticket.</p>
                </div>
              </div>
              <ReportTable columns={ticketColumns} rows={tickets} emptyText="No tickets match the selected report filters." />
              {tickets.length > 0 && (
                <div className="reports-event-list">
                  <h3>Recorded activity</h3>
                  {tickets.map((ticket) => (
                    ticket.history?.length ? (
                      <details className="reports-ticket-events" key={ticket.id}>
                        <summary>{ticket.ticketNumber} · {ticket.history.length} recorded events</summary>
                        <ul>
                          {ticket.history.map((event, index) => (
                            <li key={event.eventType + event.occurredAt + index}>
                              <strong>{event.eventType.replaceAll("_", " ")}</strong>
                              <span>{event.actorName} · {event.actorRole}</span>
                              <time>{new Date(event.occurredAt).toLocaleString()}</time>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null
                  ))}
                </div>
              )}
              </section>
            </>
          )}

          {category === "maintenance-trends" && (
            <>
              <ReportBarList
                title="Monthly ticket submissions"
                description="Ticket reports created in each month of the selected period."
                items={(trendData.monthly || []).map((row) => ({
                  label: row.month,
                  value: row.count,
                }))}
                emptyText="No monthly maintenance activity in this period."
                limit={12}
              />
              <div className="reports-chart-grid reports-chart-grid--compact">
                <ReportBarList
                  title="Tickets by status"
                  description="Current status of the matching records."
                  items={(trendData.byStatus || []).map((row) => ({
                    label: row.status,
                    value: row.count,
                    tone: row.status === "Resolved" ? "resolved"
                      : row.status === "Rejected" ? "rejected"
                        : row.status === "In Progress" ? "progress"
                          : row.status === "Work Completed" ? "completed" : "default",
                  }))}
                  emptyText="No status totals."
                />
                <ReportBarList
                  title="Tickets by urgency"
                  description="Recorded urgency levels."
                  items={(trendData.byUrgency || []).map((row) => ({
                    label: row.urgency,
                    value: row.count,
                    tone: row.urgency === "Urgent" ? "rejected"
                      : row.urgency === "Needs attention soon" ? "progress" : "default",
                  }))}
                  emptyText="No urgency totals."
                />
              </div>
              <section className="dashboard reports-panel">
                <h3>Detailed maintenance trends</h3>
              <ReportTable
                columns={[
                  { key: "month", label: "Month" },
                  { key: "count", label: "Tickets" },
                ]}
                rows={report.data?.monthly || []}
                emptyText="No monthly maintenance activity in this period."
              />
              <div className="reports-breakdown-grid">
                <div>
                  <h3>By status</h3>
                  <ReportTable columns={[{ key: "status", label: "Status" }, { key: "count", label: "Tickets" }]} rows={report.data?.byStatus || []} emptyText="No status totals." />
                </div>
                <div>
                  <h3>By urgency</h3>
                  <ReportTable columns={[{ key: "urgency", label: "Urgency" }, { key: "count", label: "Tickets" }]} rows={report.data?.byUrgency || []} emptyText="No urgency totals." />
                </div>
              </div>
              </section>
            </>
          )}

          {category === "repairer-workload" && (
            <>
              <ReportBarList
                title="Tickets assigned by Repairer"
                description="Top Repairers by total recorded assignments in this period."
                items={(report.data || []).map((row) => ({
                  label: row.repairerName,
                  value: row.ticketsAssigned,
                }))}
                emptyText="No repairer assignment history is available for this period."
              />
              <section className="dashboard reports-panel">
                <h3>Detailed repairer workload</h3>
              <ReportTable
                columns={[
                  { key: "repairerName", label: "Repairer" },
                  { key: "ticketsAssigned", label: "Tickets assigned" },
                  { key: "currentlyAssigned", label: "Currently assigned" },
                  { key: "reassignedAway", label: "Reassigned away" },
                  { key: "assignmentsCancelled", label: "Assignments cancelled" },
                  { key: "completedByRepairer", label: "Work completed" },
                ]}
                rows={report.data || []}
                emptyText="No repairer assignment history is available for this period."
              />
              </section>
            </>
          )}

          {category === "location-reports" && (
            <>
              <ReportBarList
                title="Locations with the most tickets"
                description="Locations ranked by the number of matching maintenance records."
                items={(report.data || []).map((row) => ({
                  label: row.location,
                  value: row.tickets,
                }))}
                emptyText="No location records are available for this period."
              />
              <section className="dashboard reports-panel">
                <h3>Detailed maintenance by location</h3>
              <ReportTable
                columns={[
                  { key: "location", label: "Location" },
                  { key: "floor", label: "Floor" },
                  { key: "spaceType", label: "Space type" },
                  { key: "space", label: "Space" },
                  { key: "tickets", label: "Tickets" },
                  { key: "unresolved", label: "Not resolved" },
                ]}
                rows={report.data || []}
                emptyText="No location records are available for this period."
              />
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

export default ReportsPage;
