import { API_URLS } from "../config/api";
import ManagementListControls from "../components/ManagementListControls";
import { useCallback, useEffect, useState } from "react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";

const API = API_URLS.base;

function EmailChangeRequestsPage({ token }) {
  const cacheKey = "manager:email-change-requests";
  const [requests, setRequests] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [workingId, setWorkingId] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRequests = useCallback(async ({ force = false, showLoading = true } = {}) => {
    const hasCachedData = Boolean(getSessionCache(token, cacheKey));
    if (showLoading && !hasCachedData) setLoading(true);
    setError("");

    try {
      const data = await fetchSessionCache(token, cacheKey, async () => {
        const response = await fetch(`${API}/manager/email-change-requests`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load email change requests.");
        }

        return Array.isArray(result) ? result : [];
      }, { force });

      setRequests(data);
    } catch (err) {
      setError(err.message || "Unable to load email change requests.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void Promise.resolve().then(() => loadRequests({ showLoading: true }));

    const refreshIfVisible = () => {
      if (!document.hidden) loadRequests({ showLoading: false, force: true });
    };

    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [loadRequests]);

  async function handleDecision(request, decision) {
    setWorkingId(request.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `${API}/manager/email-change-requests/${request.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ decision }),
        },
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to review this request.");
      }

      setMessage(data.message || "The email change request has been reviewed.");
      invalidateSessionCache(token, cacheKey);
      await loadRequests({ showLoading: false, force: true });
    } catch (err) {
      setError(err.message || "Unable to review this request.");
    } finally {
      setWorkingId("");
    }
  }

  const searchTerm = search.trim().toLocaleLowerCase();
  const filteredRequests = requests.filter((request) =>
    !searchTerm ||
    [
      request.user?.name,
      request.user?.username,
      request.currentEmail,
      request.newEmail,
    ].some((value) => String(value || "").toLocaleLowerCase().includes(searchTerm)),
  );

  return (
    <div className="profile-requests-page">
      <section className="screen-intro">
        <div>
          <p className="eyebrow">ACCOUNT ADMINISTRATION</p>
          <h2>Repairer Email Requests</h2>
          <p className="section-description">
            Review a Repairer's request before a verification email is sent to the new address.
          </p>
        </div>

        
      </section>

      {error && <p className="error-message" role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}

      {!loading && requests.length > 0 && (
        <ManagementListControls
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name, username or email"
        />
      )}

      {loading ? (
        <p className="empty-state">Loading email change requests...</p>
      ) : requests.length === 0 ? (
        <div className="profile-empty-state">
          <h3>No pending Repairer email requests</h3>
          <p>Repairer email changes waiting for approval will appear here.</p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="profile-empty-state">
          <h3>No matching email requests</h3>
          <p>Try another name, username or email address.</p>
        </div>
      ) : (
        <div className="profile-request-list">
          {filteredRequests.map((request) => (
            <article className="profile-request-card" key={request.id}>
              <div className="profile-request-heading">
                <div>
                  <h3>{request.user?.name || "Unknown Repairer"}</h3>
                  <p>
                    {request.user?.username
                      ? `@${request.user.username} · Repairer`
                      : "Repairer"}
                  </p>
                  <small>{request.currentEmail}</small>
                </div>
                <span className="profile-request-status">Awaiting approval</span>
              </div>

              <div className="email-change-comparison">
                <div>
                  <span>Current email</span>
                  <strong>{request.currentEmail}</strong>
                </div>
                <div>
                  <span>Requested email</span>
                  <strong>{request.newEmail}</strong>
                </div>
              </div>

              <p className="profile-request-date">
                Requested: {new Date(request.requestedAt).toLocaleString()}
              </p>

              <p className="email-change-review-note">
                Approval sends a verification link to the new address. The current email remains active until the Repairer verifies it.
              </p>

              <div className="profile-request-actions">
                <button
                  type="button"
                  className="profile-approve-button"
                  onClick={() => handleDecision(request, "approve")}
                  disabled={Boolean(workingId)}
                >
                  {workingId === request.id ? "Please wait..." : "Approve request"}
                </button>
                <button
                  type="button"
                  className="profile-reject-button"
                  onClick={() => handleDecision(request, "reject")}
                  disabled={Boolean(workingId)}
                >
                  Reject request
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default EmailChangeRequestsPage;
