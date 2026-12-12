import { API_URLS } from "../config/api";
import { useEffect, useState } from "react";

function roleLabel(role) {
  const labels = {
    manager: "Facility Manager",
    reporter: "Reporter",
    repairer: "Repairer",
  };

  return labels[role] || "FacilityFix user";
}

function initials(name) {
  return (name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function TicketParticipantProfile({ token, ticketId, participantId, label }) {
  const [isOpen, setIsOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);

  async function openProfile() {
    if (!ticketId || !participantId || loading) return;

    setIsOpen(true);
    setProfile(null);
    setError("");
    setPhotoFailed(false);
    setLoading(true);

    try {
      const response = await fetch(
        `${API_URLS.tickets}/${ticketId}/participants/${participantId}/profile`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not load this profile.");
      }

      setProfile(data.profile || null);
      if (!data.profile) {
        throw new Error("The profile information was not returned.");
      }
    } catch (requestError) {
      setError(requestError.message || "Could not load this profile.");
    } finally {
      setLoading(false);
    }
  }

  function closeProfile() {
    setIsOpen(false);
    setProfile(null);
    setError("");
    setPhotoFailed(false);
  }

  useEffect(() => {
    if (!isOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setIsOpen(false);
        setProfile(null);
        setError("");
        setPhotoFailed(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!participantId) return null;

  return (
    <>
      <button
        type="button"
        className="ticket-profile-trigger"
        onClick={openProfile}
        disabled={loading}
      >
        View {label} profile
      </button>

      {isOpen && (
        <div
          className="ticket-profile-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeProfile();
          }}
        >
          <section
            className="ticket-profile-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-profile-title"
            aria-describedby="ticket-profile-description"
          >
            <div className="ticket-profile-dialog-heading">
              <div>
                <p className="eyebrow">TICKET PARTICIPANT</p>
                <h2 id="ticket-profile-title">{label} profile</h2>
              </div>
              <button
                type="button"
                className="ticket-profile-close"
                onClick={closeProfile}
                aria-label="Close profile"
                autoFocus
              >
                ×
              </button>
            </div>

            {loading ? (
              <p className="ticket-profile-state" role="status">Loading profile...</p>
            ) : error ? (
              <div className="ticket-profile-state">
                <p className="error-message" role="alert">{error}</p>
                <button type="button" className="secondary-button" onClick={openProfile}>
                  Try again
                </button>
              </div>
            ) : profile ? (
              <>
                <div className="ticket-profile-identity">
                  {profile.profilePhotoUrl && !photoFailed ? (
                    <img
                      className="ticket-profile-photo"
                      src={profile.profilePhotoUrl}
                      alt={profile.name + " profile"}
                      onError={() => setPhotoFailed(true)}
                    />
                  ) : (
                    <div className="ticket-profile-avatar" aria-hidden="true">
                      {initials(profile.name)}
                    </div>
                  )}

                  <div className="ticket-profile-primary">
                    <h3>{profile.name}</h3>
                    <p>{roleLabel(profile.role)}</p>
                    {profile.username && <span>@{profile.username}</span>}
                  </div>
                </div>

                <div className="ticket-profile-details" id="ticket-profile-description">
                  <div>
                    <span>Role</span>
                    <strong>{roleLabel(profile.role)}</strong>
                  </div>
                  {profile.email && (
                    <div>
                      <span>Email address</span>
                      <strong className="ticket-profile-email">{profile.email}</strong>
                    </div>
                  )}
                  <div>
                    <span>Account status</span>
                    <strong>{profile.accountStatus || "Active"}</strong>
                  </div>
                </div>

                <p className="ticket-profile-privacy-note">
                  {profile.email
                    ? "Contact information is visible to the Facility Manager."
                    : "Email addresses are only visible to the Facility Manager."}
                </p>
              </>
            ) : (
              <p className="ticket-profile-state">No profile information is available.</p>
            )}

            <div className="ticket-profile-dialog-actions">
              <button type="button" onClick={closeProfile}>Close</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export default TicketParticipantProfile;
