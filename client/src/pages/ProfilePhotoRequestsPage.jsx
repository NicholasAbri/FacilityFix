import { API_URLS } from "../config/api";
import { useCallback, useEffect, useState } from "react";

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
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API}/manager/profile-photo-requests`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load photo requests.");
      }

      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Unable to load photo requests.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function handleDecision(request, decision) {
    setWorkingId(request.id);
    setError("");
    setMessage("");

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

      setMessage(data.message || "The request has been reviewed.");
      await loadRequests();
    } catch (err) {
      setError(err.message || "Unable to review this request.");
    } finally {
      setWorkingId("");
    }
  }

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

        <button
          type="button"
          className="refresh-button"
          onClick={loadRequests}
          disabled={loading || Boolean(workingId)}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </section>

      {error && <p className="error-message" role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}

      {loading ? (
        <p className="empty-state">Loading profile photo requests...</p>
      ) : requests.length === 0 ? (
        <div className="profile-empty-state">
          <h3>No pending photo requests</h3>
          <p>New Reporter and Repairer photo requests will appear here.</p>
        </div>
      ) : (
        <div className="profile-request-list">
          {requests.map((request) => {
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
