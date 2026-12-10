import { API_URLS } from "../config/api";
import ConfirmationModal from "../components/ConfirmationModal";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache } from "../utils/sessionCache";

const API = API_URLS.base;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const CROP_SIZE = 240;
const CROP_OUTPUT_SIZE = 512;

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
  const cachedProfile = getSessionCache(token, "profile")?.data;
  const [profile, setProfile] = useState(cachedProfile?.user || null);
  const [pendingPhotoRequest, setPendingPhotoRequest] = useState(cachedProfile?.pendingPhotoRequest || null);
  const [pendingEmailChange, setPendingEmailChange] = useState(cachedProfile?.pendingEmailChange || null);
  const [name, setName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [username, setUsername] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [imageDimensions, setImageDimensions] = useState(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(() => !cachedProfile);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);
  const [requestingEmail, setRequestingEmail] = useState(false);
  const [error, setError] = useState("");
  const cropImageRef = useRef(null);
  const cropFrameRef = useRef(null);
  const dragRef = useRef(null);
  const toastTimerRef = useRef(null);

  const loadProfile = useCallback(async ({ force = false, showLoading = true } = {}) => {
    const hasCachedProfile = Boolean(getSessionCache(token, "profile"));
    if (showLoading && !hasCachedProfile) setLoading(true);
    setError("");

    try {
      const data = await fetchSessionCache(token, "profile", async () => {
        const response = await fetch(`${API}/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load your profile.");
        }

        return {
          user: result.user,
          pendingPhotoRequest: result.pendingPhotoRequest || null,
          pendingEmailChange: result.pendingEmailChange || null,
        };
      }, { force });

      setProfile(data.user);
      setPendingPhotoRequest(data.pendingPhotoRequest || null);
      invalidateSessionCache(token, "profile");
      setPendingEmailChange(data.pendingEmailChange || null);
      setName(data.user.name || "");
      setUsername(data.user.username || "");
      onUserUpdated?.(data.user);
    } catch (err) {
      setError(err.message || "Unable to load your profile.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [token, onUserUpdated]);

  useEffect(() => {
    loadProfile({ showLoading: true });

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadProfile({ showLoading: false, force: true });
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
  }, [loadProfile]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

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

  function getCropDisplaySize(zoom = cropZoom) {
    if (!imageDimensions) return { width: CROP_SIZE, height: CROP_SIZE };

    const aspectRatio = imageDimensions.width / imageDimensions.height;
    const width = aspectRatio >= 1 ? CROP_SIZE * aspectRatio : CROP_SIZE;
    const height = aspectRatio >= 1 ? CROP_SIZE : CROP_SIZE / aspectRatio;

    return { width: width * zoom, height: height * zoom };
  }

  function clampCropOffset(x, y, zoom = cropZoom) {
    const displaySize = getCropDisplaySize(zoom);
    const maxX = Math.max(0, (displaySize.width - CROP_SIZE) / 2);
    const maxY = Math.max(0, (displaySize.height - CROP_SIZE) / 2);

    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }

  function handleCropImageLoad(event) {
    setImageDimensions({
      width: event.currentTarget.naturalWidth,
      height: event.currentTarget.naturalHeight,
    });
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
  }

  function handleCropPointerDown(event) {
    if (!imageDimensions || event.button !== 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: cropOffset.x,
      originY: cropOffset.y,
    };
  }

  function handleCropPointerMove(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    setCropOffset(
      clampCropOffset(
        drag.originX + event.clientX - drag.startX,
        drag.originY + event.clientY - drag.startY,
      ),
    );
  }

  function handleCropPointerUp(event) {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  }

  function handleCropZoomChange(event) {
    const nextZoom = Number(event.target.value);
    setCropZoom(nextZoom);
    setCropOffset((current) => clampCropOffset(current.x, current.y, nextZoom));
  }

  function resetCrop() {
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
  }

  async function createCroppedPhoto() {
    const image = cropImageRef.current;
    if (!image || !imageDimensions) {
      throw new Error("The photo is still loading. Please try again.");
    }

    const displaySize = getCropDisplaySize();
    const imageLeft = (CROP_SIZE - displaySize.width) / 2 + cropOffset.x;
    const imageTop = (CROP_SIZE - displaySize.height) / 2 + cropOffset.y;
    const sourceX = Math.max(0, ((0 - imageLeft) / displaySize.width) * imageDimensions.width);
    const sourceY = Math.max(0, ((0 - imageTop) / displaySize.height) * imageDimensions.height);
    const sourceWidth = Math.min(
      imageDimensions.width - sourceX,
      (CROP_SIZE / displaySize.width) * imageDimensions.width,
    );
    const sourceHeight = Math.min(
      imageDimensions.height - sourceY,
      (CROP_SIZE / displaySize.height) * imageDimensions.height,
    );

    const canvas = document.createElement("canvas");
    canvas.width = CROP_OUTPUT_SIZE;
    canvas.height = CROP_OUTPUT_SIZE;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare this photo.");

    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      CROP_OUTPUT_SIZE,
      CROP_OUTPUT_SIZE,
    );

    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.92);
    });

    if (!blob) throw new Error("Unable to crop this photo. Please try another image.");

    return new File([blob], "profile-photo.jpg", {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  }

  function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    setError("");

    if (!file) return;
    event.currentTarget.value = "";

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setSelectedPhoto(null);
      setPhotoPreview("");
      setImageDimensions(null);
      event.target.value = "";
      showToast("error", "Choose a JPG, PNG or WebP image.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setSelectedPhoto(null);
      setPhotoPreview("");
      setImageDimensions(null);
      event.target.value = "";
      showToast("error", "The image must not exceed 5 MB.");
      return;
    }

    setSelectedPhoto(file);
    setImageDimensions(null);
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    setError("");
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

      invalidateSessionCache(token, "profile");
      setProfile(data.user);
      setName(data.user.name || "");
      setUsername(data.user.username || "");
      onUserUpdated?.(data.user);
      showToast("success", data.message || "Your profile has been updated.");
    } catch (err) {
      showToast("error", err.message || "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  }


  async function handleRequestEmailChange(event) {
    event.preventDefault();
    setError("");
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
      showToast("success", data.message || "Your email change request has been submitted.");
    } catch (err) {
      showToast("error", err.message || "Unable to request an email change.");
    } finally {
      setRequestingEmail(false);
    }
  }

  async function handleUploadPhoto(event) {
    event.preventDefault();

    if (!selectedPhoto) {
      showToast("error", "Choose a profile photo first.");
      return;
    }

    setError("");
    setUploading(true);

    try {
      const formData = new FormData();
      const croppedPhoto = await createCroppedPhoto();
      formData.append("photo", croppedPhoto);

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
        invalidateSessionCache(token, "profile");
        setProfile(data.user);
        onUserUpdated?.(data.user);
      }

      if (data.pendingPhotoRequest) {
        setPendingPhotoRequest(data.pendingPhotoRequest);
      }

      setSelectedPhoto(null);
      setPhotoPreview("");
      setImageDimensions(null);
      setCropZoom(1);
      setCropOffset({ x: 0, y: 0 });
      showToast("success", data.message || "Your profile photo has been submitted.");
    } catch (err) {
      showToast("error", err.message || "Unable to upload your profile photo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleRemovePhoto() {
    if (!activePhoto || deletingPhoto) return;

    setError("");
    setDeletingPhoto(true);

    try {
      const response = await fetch(`${API}/profile/photo`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to remove your profile photo.");
      }

      invalidateSessionCache(token, "profile");
      setProfile(data.user);
      onUserUpdated?.(data.user);
      setConfirmRemovePhoto(false);
      showToast("success", data.message || "Your profile photo has been removed.");
    } catch (err) {
      showToast("error", err.message || "Unable to remove your profile photo.");
    } finally {
      setDeletingPhoto(false);
    }
  }

  if (loading) {
    return <p className="empty-state">Loading your profile...</p>;
  }

  if (!profile) {
    return (
      <div className="profile-page">
        {error && <p className="error-message" role="alert">{error}</p>}
        <button type="button" className="refresh-button" onClick={() => loadProfile({ force: true })>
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
            <span>Current email</span>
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
              {activePhoto ? (
                <img src={activePhoto} alt="Your current profile photo" />
              ) : (
                <span>{initials(profile.name)}</span>
              )}
            </div>
            <div>
              <strong>Current photo</strong>
              <p>
                {isManager
                  ? "Your new photo takes effect immediately after upload."
                  : "Your current photo stays active until a Manager approves the replacement."}
              </p>
            </div>
          </div>

          {activePhoto && (
            <button
              type="button"
              className="profile-photo-remove-button"
              onClick={() => setConfirmRemovePhoto(true)}
              disabled={deletingPhoto || uploading}
            >
              {deletingPhoto ? "Removing photo..." : "Remove current photo"}
            </button>
          )}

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

          {selectedPhoto && (
            <div className="profile-crop-editor">
              <div className="profile-crop-heading">
                <div>
                  <strong>Adjust your photo</strong>
                  <p>Drag the image to reposition it. Use the slider to zoom.</p>
                </div>
                <button type="button" className="profile-crop-reset" onClick={resetCrop}>
                  Reset
                </button>
              </div>

              <div
                className="profile-crop-frame"
                ref={cropFrameRef}
                onPointerDown={handleCropPointerDown}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                aria-label="Photo crop area. Drag to reposition the image."
              >
                <img
                  ref={cropImageRef}
                  src={photoPreview}
                  alt="Photo being cropped"
                  draggable="false"
                  onLoad={handleCropImageLoad}
                  style={
                    imageDimensions
                      ? {
                          width: `${getCropDisplaySize().width}px`,
                          height: `${getCropDisplaySize().height}px`,
                          transform: `translate(-50%, -50%) translate(${cropOffset.x}px, ${cropOffset.y}px)`,
                        }
                      : undefined
                  }
                />
                <div className="profile-crop-frame-outline" aria-hidden="true" />
              </div>

              <div className="profile-crop-controls">
                <label>
                  Zoom
                  <input
                    type="range"
                    min="1"
                    max="3"
                    step="0.05"
                    value={cropZoom}
                    onChange={handleCropZoomChange}
                    disabled={!imageDimensions}
                  />
                </label>
                <span>{Math.round(cropZoom * 100)}%</span>
              </div>
              <small className="profile-crop-help">
                The square shown above is the part that will be saved as your profile photo.
              </small>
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

      <ConfirmationModal
        open={confirmRemovePhoto}
        title="Remove your profile photo?"
        description="Your current photo will be removed and your initials avatar will appear instead. This does not cancel any photo replacement request waiting for Manager approval."
        confirmLabel="Yes, remove photo"
        cancelLabel="No, keep photo"
        onConfirm={handleRemovePhoto}
        onCancel={() => setConfirmRemovePhoto(false)}
        isLoading={deletingPhoto}
        variant="danger"
      />
    </div>
  );
}

export default ProfilePage;
