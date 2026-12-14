import { API_URLS } from "../config/api";
import ManagementListControls from "../components/ManagementListControls";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";

const API = API_URLS.base;

function initials(name) {
  return (name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function ProfilePhotoRequestsPage({ token }) {
  const cacheKey = "manager:photo-requests";
  const [requests, setRequests] = useState(() => getSessionCache(token, cacheKey)?.data || []);
  const [loading, setLoading] = useState(() => !getSessionCache(token, cacheKey));
  const [workingId, setWorkingId] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const loadRequests = useCallback(async ({ force = false, showLoading = true } = {}) => {
    const hasCachedData = Boolean(getSessionCache(token, cacheKey));
    if (showLoading && !hasCachedData) setLoading(true);
    setError("");

    try {
      const data = await fetchSessionCache(token, cacheKey, async () => {
        const response = await fetch(`${API}/manager/profile-photo-requests`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load photo requests.");
        }

        return Array.isArray(result) ? result : [];
      }, { force });

      setRequests(data);
    } catch (err) {
      setError(err.message || "Unable to load photo requests.");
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

  async function handleDecision(request, decision) {
    setWorkingId(request.id);
    setError("");

    try {
      const response = await fetch(
        `${API}/manager/profile-photo-requests/${request.id}`,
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

      showToast("success", data.message || "The request has been reviewed.");
      invalidateSessionCache(token, cacheKey);
      await loadRequests({ showLoading: false, force: true });
    } catch (err) {
      showToast("error", err.message || "Unable to review this request.");
    } finally {
      setWorkingId("");
    }
  }

  const searchTerm = search.trim().toLocaleLowerCase();
  const filteredRequests = requests.filter((request) => {
    const account = request.user || {};
    const matchesSearch = !searchTerm ||
      [account.name, account.username, account.email].some((value) =>
        String(value || "").toLocaleLowerCase().includes(searchTerm),
      );
    const matchesRole = roleFilter === "all" || account.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="profile-requests-page">
      <section className="screen-intro">
        <div>
          <p className="eyebrow">ACCOUNT ADMINISTRATION</p>
          <h2>Profile Photo Requests</h2>
          <p className="section-description">
            Review profile photo replacements submitted by Reporters and Repairers.
          </p>
        </div>

        
      </section>

      {error && <p className="error-message" role="alert">{error}</p>}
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

      {!loading && requests.length > 0 && (
        <ManagementListControls
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name, username or email"
          filters={[{
            key: "role",
            label: "Account role",
            value: roleFilter,
            defaultValue: "all",
            options: [
              { value: "all", label: "All roles" },
              { value: "reporter", label: "Reporters" },
              { value: "repairer", label: "Repairers" },
            ],
          }]}
          onFilterChange={(key, value) => {
            if (key === "role") setRoleFilter(value);
          }}
        />
      )}

      {loading ? (
        <p className="empty-state">Loading profile photo requests...</p>
      ) : requests.length === 0 ? (
        <div className="profile-empty-state">
          <h3>No pending photo requests</h3>
          <p>New Reporter and Repairer photo requests will appear here.</p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="profile-empty-state">
          <h3>No matching photo requests</h3>
          <p>Try another name, username, email or account role.</p>
        </div>
      ) : (
        <div className="profile-request-list">
          {filteredRequests.map((request) => {
            const account = request.user || {};

            return (
              <article className="profile-request-card" key={request.id}>
                <div className="profile-request-heading">
                  <div className="profile-request-user">
                    <div className="profile-avatar-small">
                      {account.profilePhotoUrl ? (
                        <img src={account.profilePhotoUrl} alt="" />
                      ) : (
                        <span>{initials(account.name)}</span>
                      )}
                    </div>
                    <div>
                      <h3>{account.name || "Unknown user"}</h3>
                      <p>
                        {account.role === "repairer" ? "Repairer" : "Reporter"}
                        {account.username ? ` · @${account.username}` : ""}
                      </p>
                      <small>{account.email || "No email available"}</small>
                    </div>
                  </div>
                  <span className="profile-request-status">Pending</span>
                </div>

                <div className="profile-request-images">
                  <div>
                    <span>Current approved photo</span>
                    <div className="profile-request-image">
                      {account.profilePhotoUrl ? (
                        <img src={account.profilePhotoUrl} alt="Current approved profile" />
                      ) : (
                        <span>No profile photo</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span>Requested replacement</span>
                    <div className="profile-request-image">
                      <img src={request.photoUrl} alt="Requested replacement profile" />
                    </div>
                  </div>
                </div>

                <p className="profile-request-date">
                  Submitted: {new Date(request.requestedAt).toLocaleString()}
                </p>

                <div className="profile-request-actions">
                  <button
                    type="button"
                    className="profile-approve-button"
                    onClick={() => handleDecision(request, "approve")}
                    disabled={Boolean(workingId)}
                  >
                    {workingId === request.id ? "Please wait..." : "Approve photo"}
                  </button>
                  <button
                    type="button"
                    className="profile-reject-button"
                    onClick={() => handleDecision(request, "reject")}
                    disabled={Boolean(workingId)}
                  >
                    Reject
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ProfilePhotoRequestsPage;
