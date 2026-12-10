import { API_URLS } from "../config/api";
import { useCallback, useEffect, useState } from "react";

const API = API_URLS.base;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function roleLabel(role) {
  const labels = {
    manager: "Facility Manager",
    reporter: "Reporter",
    repairer: "Repairer",
  };

  return labels[role] || "User";
}

function initials(name) {
  return (name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function ProfilePage({ token, onUserUpdated }) {
  const [profile, setProfile] = useState(null);
  const [pendingPhotoRequest, setPendingPhotoRequest] = useState(null);
  const [pendingEmailChange, setPendingEmailChange] = useState(null);
  const [name, setName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [username, setUsername] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [requestingEmail, setRequestingEmail] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API}/profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load your profile.");
      }

      setProfile(data.user);
      setPendingPhotoRequest(data.pendingPhotoRequest || null);
      setPendingEmailChange(data.pendingEmailChange || null);
      setName(data.user.name || "");
      setUsername(data.user.username || "");
      onUserUpdated?.(data.user);
    } catch (err) {
      setError(err.message || "Unable to load your profile.");
    } finally {
      setLoading(false);
    }
  }, [token, onUserUpdated]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    setError("");
    setMessage("");

    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setSelectedPhoto(null);
      setPhotoPreview("");
      event.target.value = "";
      setError("Choose a JPG, PNG or WebP image.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setSelectedPhoto(null);
      setPhotoPreview("");
      event.target.value = "";
      setError("The image must not exceed 5 MB.");
      return;
    }

    setSelectedPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);

    const body = { name: name.trim().replace(/\s+/g, " ") };

    if (username.trim()) {
      body.username = username.trim().toLowerCase();
    }

    try {
      const response = await fetch(`${API}/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to save your profile.");
      }

      setProfile(data.user);
      setName(data.user.name || "");
      setUsername(data.user.username || "");
      onUserUpdated?.(data.user);
      setMessage(data.message || "Your profile has been updated.");
    } catch (err) {
      setError(err.message || "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  }


  async function handleRequestEmailChange(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setRequestingEmail(true);

    try {
      const response = await fetch(`${API}/profile/email-change`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email: newEmail.trim().toLowerCase() }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to request an email change.");
      }

      setPendingEmailChange(data.pendingEmailChange || null);
      setNewEmail("");
      setMessage(data.message || "Your email change request has been submitted.");
    } catch (err) {
      setError(err.message || "Unable to request an email change.");
    } finally {
      setRequestingEmail(false);
    }
  }

  async function handleUploadPhoto(event) {
    event.preventDefault();

    if (!selectedPhoto) {
      setError("Choose a profile photo first.");
      return;
    }

    setError("");
    setMessage("");
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("photo", selectedPhoto);

      const response = await fetch(`${API}/profile/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to upload your profile photo.");
      }

      if (data.user) {
        setProfile(data.user);
        onUserUpdated?.(data.user);
      }

      if (data.pendingPhotoRequest) {
        setPendingPhotoRequest(data.pendingPhotoRequest);
      }

      setSelectedPhoto(null);
      setPhotoPreview("");
      setMessage(data.message || "Your profile photo has been submitted.");
    } catch (err) {
      setError(err.message || "Unable to upload your profile photo.");
    } finally {
      setUploading(false);
    }
  }

  if (loading) {
    return <p className="empty-state">Loading your profile...</p>;
  }

  if (!profile) {
    return (
      <div className="profile-page">
        {error && <p className="error-message" role="alert">{error}</p>}
        <button type="button" className="refresh-button" onClick={loadProfile}>
          Try again
        </button>
      </div>
    );
  }

  const isManager = profile.role === "manager";
  const activePhoto = profile.profilePhotoUrl;
  const selectedPreview = photoPreview || activePhoto;

  return (
    <div className="profile-page">
      <section className="screen-intro">
        <div>
          <p className="eyebrow">ACCOUNT</p>
          <h2>My Profile</h2>
          <p className="section-description">
            Manage the personal details shown across your FacilityFix workspace.
          </p>
        </div>
      </section>

      {error && <p className="error-message" role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}

      <div className="profile-grid">
        <section className="profile-card profile-summary-card">
          <div className="profile-avatar-large">
            {activePhoto ? (
              <img src={activePhoto} alt="Your current profile" />
            ) : (
              <span>{initials(profile.name)}</span>
            )}
          </div>

          <h3>{profile.name}</h3>
          <p className="profile-username">
            {profile.username ? `@${profile.username}` : "Username not set"}
          </p>

          <div className="profile-summary-details">
            <div>
              <span>Role</span>
              <strong>{roleLabel(profile.role)}</strong>
            </div>
            <div>
              <span>Account status</span>
              <strong>{profile.isActive ? "Active" : "Inactive"}</strong>
            </div>
          </div>
        </section>

        <section className="profile-card">
          <div className="profile-card-heading">
            <div>
              <h3>Personal details</h3>
              <p>Update the name and username connected to your account.</p>
            </div>
          </div>

          <form className="profile-form" onSubmit={handleSaveProfile}>
            <label>
              Full name
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                required
                autoComplete="name"
              />
            </label>

            <label>
              Username
              <input
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                minLength={3}
                maxLength={24}
                placeholder="e.g. alex.mensah"
                autoComplete="username"
              />
              <small>
                Use 3–24 characters. Letters, numbers, dots, underscores and
                hyphens are allowed. Usernames must be unique.
              </small>
            </label>

            <button type="submit" className="profile-primary-button" disabled={saving}>
              {saving ? "Saving..." : "Save personal details"}
            </button>
          </form>
        </section>


        <section className="profile-card profile-email-card">
          <div className="profile-card-heading">
            <div>
              <h3>Email address</h3>
              <p>Your current address stays active until the new address is verified.</p>
            </div>
          </div>

          <div className="profile-current-email">
            <span>Current verified email</span>
            <strong>{profile.email}</strong>
          </div>

          {pendingEmailChange ? (
            <div className="profile-pending-email" role="status">
              <strong>
                {pendingEmailChange.stage === "manager_approval"
                  ? "Waiting for Manager approval"
                  : "Waiting for email verification"}
              </strong>
              <p>
                Requested address: <b>{pendingEmailChange.email}</b>
              </p>
              <p>
                {pendingEmailChange.stage === "manager_approval"
                  ? "A Manager must approve this Repairer email change before a verification email is sent."
                  : "Open the verification link sent to the new inbox. Your current email remains active until that link is used."}
              </p>
              {pendingEmailChange.expiresAt && (
                <small>
                  Verification link expires:{" "}
                  {new Date(pendingEmailChange.expiresAt).toLocaleString()}
                </small>
              )}
            </div>
          ) : (
            <form className="profile-form" onSubmit={handleRequestEmailChange}>
              <label>
                New email address
                <input
                  type="email"
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                  placeholder="you@example.com"
                  maxLength={254}
                  autoComplete="email"
                  required
                />
              </label>

              <small>
                {profile.role === "repairer"
                  ? "Repairer email changes require Manager approval and then verification in the new inbox."
                  : "A single-use verification link will be sent to your new inbox. It expires after 30 minutes."}
              </small>

              <button
                type="submit"
                className="profile-primary-button"
                disabled={requestingEmail || !newEmail.trim()}
              >
                {requestingEmail ? "Submitting..." : "Request email change"}
              </button>
            </form>
          )}
        </section>

        <section className="profile-card profile-photo-card">
          <div className="profile-card-heading">
            <div>
              <h3>Profile photo</h3>
              <p>
                JPG, PNG or WebP. Maximum file size: 5 MB.
              </p>
            </div>
          </div>

          <div className="profile-photo-preview-row">
            <div className="profile-avatar-large profile-avatar-preview">
              {selectedPreview ? (
                <img
                  src={selectedPreview}
                  alt={photoPreview ? "Selected profile photo preview" : "Current profile"}
                />
              ) : (
                <span>{initials(profile.name)}</span>
              )}
            </div>
            <div>
              <strong>{photoPreview ? "New photo selected" : "Current photo"}</strong>
              <p>
                {isManager
                  ? "Your photo updates immediately after upload."
                  : "Your current photo stays active until a Manager approves the replacement."}
              </p>
            </div>
          </div>

          {pendingPhotoRequest && (
            <div className="profile-pending-photo" role="status">
              <strong>Photo approval pending</strong>
              <p>
                Your requested replacement is waiting for the Facility Manager.
                Your current profile photo remains active.
              </p>
              <img src={pendingPhotoRequest.photoUrl} alt="Photo awaiting approval" />
            </div>
          )}

          <form className="profile-form" onSubmit={handleUploadPhoto}>
            <label>
              Choose a new photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoChange}
                disabled={Boolean(pendingPhotoRequest) || uploading}
              />
            </label>

            <button
              type="submit"
              className="profile-primary-button"
              disabled={!selectedPhoto || uploading || Boolean(pendingPhotoRequest)}
            >
              {uploading
                ? "Uploading..."
                : isManager
                  ? "Update profile photo"
                  : "Submit photo for approval"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export default ProfilePage;
