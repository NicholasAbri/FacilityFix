import LoadingSpinner from "../components/LoadingSpinner";
import { API_URLS } from "../config/api";
import ConfirmationModal from "../components/ConfirmationModal";
import ManagementListControls from "../components/ManagementListControls";
import { useCallback, useEffect, useState } from "react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";

const API = API_URLS.base;

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

async function readJson(response) {
  const text = await response.text();

  try {
    return JSON.parse(text);
  } catch {
    return {
      message:
        "The server sent an unexpected response. Make sure the backend is running the latest code.",
    };
  }
}

function formatDate(value) {
  if (!value) return "";

  return new Date(value).toLocaleString();
}

function ReporterAccessRequests({ token, onUpdated }) {
  const [status, setStatus] = useState("pending");
  const [searchTerm, setSearchTerm] = useState("");
  const cacheKey = `manager:reporter-access:${status}`;
  const [requests, setRequests] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [actingId, setActingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState(null);

  const loadRequests = useCallback(
    async ({ showLoading = true, force = false } = {}) => {
      const hasCachedData = Boolean(getSessionCache(token, cacheKey));
      if (showLoading && !hasCachedData) setLoading(true);

      try {
        const data = await fetchSessionCache(token, cacheKey, async () => {
          const response = await fetch(
            `${API}/manager/access-requests?status=${status}`,
            { headers: { Authorization: `Bearer ${token}` } },
          );

          const result = await readJson(response);
          if (!response.ok) {
            throw new Error(result.message || "Could not load access requests.");
          }

          return Array.isArray(result) ? result : [];
        }, { force });

        setRequests(data);
        setError("");
      } catch (err) {
        setError(err.message || "Could not load access requests.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [token, status, cacheKey],
  );

  useEffect(() => {
    const cachedData = getSessionCache(token, cacheKey)?.data;
    const hasCachedData = Boolean(cachedData);

    void Promise.resolve().then(() => {
      if (hasCachedData) {
        setRequests(cachedData);
        setLoading(false);
      } else {
        setRequests([]);
        setLoading(true);
      }

      return loadRequests({ showLoading: !hasCachedData });
    });

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadRequests({ showLoading: false, force: true });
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
  }, [loadRequests, token, cacheKey]);

  function requestDecision(request, action) {
    setConfirmation({ request, action });
  }

  async function handleDecision() {
    if (!confirmation) return;

    const { request, action } = confirmation;
    setActingId(request.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `${API}/manager/access-requests/${request.id}/${action}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(data.message || `Could not ${action} this request.`);
      }

      setMessage(data.message || "Request updated.");

      invalidateSessionCache(token, "announcements:recipients");
      invalidateSessionCache(token, [
        "manager:reporter-access:pending",
        "manager:reporter-access:approved",
        "manager:reporter-access:rejected",
      ]);
      await loadRequests({ showLoading: false, force: true });

      if (onUpdated) onUpdated();
    } catch (err) {
      setError(err.message || `Could not ${action} this request.`);
    } finally {
      setActingId(null);
      setConfirmation(null);
    }
  }

  const filteredRequests = requests.filter((request) => {
    const query = searchTerm.trim().toLocaleLowerCase();
    if (!query) return true;
    return [request.name, request.email].filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
  });

  const currentLabel = status.charAt(0).toUpperCase() + status.slice(1);

  return (
    <section className="dashboard">
      <div className="dashboard-heading">
        <div>
          <h3>{currentLabel} Access Requests</h3>
          <p className="section-description">
            Review people requesting permission to use FacilityFix as Reporters.
          </p>
        </div>

        
      </div>

      <div style={{ display: "flex", gap: "8px", marginBottom: "14px" }}>
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={
              status === tab.key ? "reactivate-button" : "refresh-button"
            }
            onClick={() => {
              setStatus(tab.key);
              setMessage("");
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!loading && requests.length > 0 && (
        <ManagementListControls
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchLabel="Search access requests"
          searchPlaceholder="Applicant name or email"
          resultCount={filteredRequests.length}
          totalCount={requests.length}
        />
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

      {loading ? (
        <div className="empty-state"><LoadingSpinner label="Loading access requests" /></div>
      ) : requests.length === 0 ? (
        <p className="empty-state">
          There are no {status} Reporter access requests.
        </p>
      ) : filteredRequests.length === 0 ? (
        <p className="empty-state">No access requests match your search.</p>
      ) : (
        <div className="reporter-list">
          {filteredRequests.map((request) => (
            <article className="reporter-row" key={request.id}>
              <div className="reporter-info">
                <h3>{request.name}</h3>
                <p>{request.email}</p>

                <div className="reporter-meta">
                  <span>Requested: {formatDate(request.createdAt)}</span>

                  {request.reviewedAt && (
                    <span>Reviewed: {formatDate(request.reviewedAt)}</span>
                  )}

                  <span
                    className={
                      request.status === "approved"
                        ? "reporter-status active"
                        : request.status === "rejected"
                          ? "reporter-status revoked"
                          : "reporter-status"
                    }
                  >
                    {request.status.charAt(0).toUpperCase() +
                      request.status.slice(1)}
                  </span>
                </div>
              </div>

              {request.status === "pending" && (
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="reactivate-button"
                    disabled={actingId === request.id}
                    onClick={() => requestDecision(request, "approve")}
                  >
                    {actingId === request.id ? "Working..." : "Approve"}
                  </button>

                  <button
                    type="button"
                    className="revoke-button"
                    disabled={actingId === request.id}
                    onClick={() => requestDecision(request, "reject")}
                  >
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <ConfirmationModal
        open={Boolean(confirmation)}
        title={
          confirmation?.action === "approve"
            ? "Approve this Reporter request?"
            : "Reject this Reporter request?"
        }
        description={
          confirmation?.action === "approve"
            ? `This will approve ${confirmation.request.name} to register and use FacilityFix as a Reporter.`
            : `This will reject the access request submitted by ${confirmation?.request.name || "this applicant"}.`
        }
        confirmLabel={confirmation?.action === "approve" ? "Yes, approve" : "Yes, reject"}
        cancelLabel="No, go back"
        onConfirm={handleDecision}
        onCancel={() => setConfirmation(null)}
        isLoading={Boolean(actingId)}
        variant={confirmation?.action === "reject" ? "danger" : "primary"}
      />
    </section>
  );
}

export default ReporterAccessRequests;
