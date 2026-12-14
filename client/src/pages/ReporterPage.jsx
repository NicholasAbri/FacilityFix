import FacilitySelect from "../components/FacilitySelect";
import { API_URLS } from "../config/api";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { invalidateSessionCache } from "../utils/sessionCache";
import FacilityLocationSelector from "../components/FacilityLocationSelector";

const API_URL = API_URLS.tickets;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const MAX_FILE_SIZE = 5 * 1024 * 1024;

function ReporterPage({ token, onTicketsChanged }) {
  const [form, setForm] = useState({
    description: "",
    urgency: "Not urgent",
  });
  const [locationSelection, setLocationSelection] = useState({
    locationType: "registered",
    floorId: "",
    spaceTypeId: "",
    spaceId: "",
    unlistedLocationDescription: "",
  });

  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedTicket, setSubmittedTicket] = useState(null);

  const photoInputRef = useRef(null);

  // Clean up the temporary image preview when it changes
  // or when this component is removed.
  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  // Close the confirmation popup using Escape.
  useEffect(() => {
    if (!submittedTicket) return;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setSubmittedTicket(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [submittedTicket]);

  // Handle changes to the text fields.
  function handleChange(event) {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  }

  // Handle photo selection and validation.
  function handlePhotoChange(event) {
    const selectedFile = event.target.files?.[0];

    setError("");

    if (!selectedFile) {
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(selectedFile.type)) {
      setPhoto(null);
      setPhotoPreview("");
      event.target.value = "";

      setError("Please select a JPG, PNG, or WebP image.");
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setPhoto(null);
      setPhotoPreview("");
      event.target.value = "";

      setError("The photo must not exceed 5 MB.");
      return;
    }

    setPhoto(selectedFile);
    setPhotoPreview(URL.createObjectURL(selectedFile));
  }

  // Remove the selected photo.
  function removePhoto() {
    setPhoto(null);
    setPhotoPreview("");

    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }
  }

  // Submit the ticket and optional photo.
  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    setSubmittedTicket(null);
    setSubmitting(true);

    try {
      const formData = new FormData();

      Object.entries(locationSelection).forEach(([key, value]) => {
        formData.append(key, value);
      });
      formData.append("description", form.description);
      formData.append("urgency", form.urgency);

      if (photo) {
        formData.append("photo", photo);
      }

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await response.json();

      if (response.status === 401) {
        throw new Error("Your session has expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.message || "Ticket submission failed.");
      }

      if (!data.ticket?.ticketNumber) {
        throw new Error(
          "Ticket submitted, but its reference number could not be retrieved. Please check My Tickets before submitting again.",
        );
      }

      // Store the actual ticket reference returned by the backend.
      setSubmittedTicket({
        ticketNumber: data.ticket.ticketNumber,
      });

      // Reset the form after successful submission.
      setForm({
        description: "",
        urgency: "Not urgent",
      });
      setLocationSelection({
        locationType: "registered",
        floorId: "",
        spaceTypeId: "",
        spaceId: "",
        unlistedLocationDescription: "",
      });

      removePhoto();

      invalidateSessionCache(token, "tickets:reporter");

      if (onTicketsChanged) {
        await onTicketsChanged(true);
      }
    } catch (err) {
      setError(err.message || "Could not connect to FacilityFix.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="form-section reporter-form-section">
      <h2>Report a maintenance issue</h2>

      <p className="section-description">
        Tell us what needs fixing and where the issue occurred. You may also
        attach a photo to help explain the problem.
      </p>

      <form onSubmit={handleSubmit}>
        <FacilityLocationSelector
          token={token}
          value={locationSelection}
          onChange={setLocationSelection}
          disabled={submitting}
        />

        <label htmlFor="description">Issue description</label>

        <textarea
          id="description"
          name="description"
          value={form.description}
          onChange={handleChange}
          placeholder="Describe the maintenance issue..."
          rows={4}
          required
        />

        <label htmlFor="urgency">
          How quickly does this issue need attention?
        </label>

        <FacilitySelect
          id="urgency"
          name="urgency"
          value={form.urgency}
          onChange={handleChange}
        >
          <option value="Not urgent">Not urgent</option>
          <option value="Needs attention soon">Needs attention soon</option>
          <option value="Urgent">Urgent</option>
        </FacilitySelect>

        {/* OPTIONAL PHOTO UPLOAD */}
        <div className="photo-upload-field">
          <label htmlFor="ticket-photo">Attach a photo (optional)</label>

          <p className="field-help">
            JPG, PNG or WebP. Maximum file size: 5 MB.
          </p>

          <input
            ref={photoInputRef}
            id="ticket-photo"
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoChange}
            disabled={submitting}
          />

          {photoPreview && (
            <div className="photo-preview">
              <img
                src={photoPreview}
                alt="Preview of the selected maintenance issue"
              />

              <div className="photo-preview-details">
                <span>{photo.name}</span>
                <small>{(photo.size / (1024 * 1024)).toFixed(2)} MB</small>
              </div>

              <button
                type="button"
                className="remove-photo-button"
                onClick={removePhoto}
                disabled={submitting}
              >
                Remove photo
              </button>
            </div>
          )}
        </div>

        <button type="submit" disabled={submitting}>
          {submitting ? "Submitting..." : "Submit ticket"}
        </button>
      </form>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {/* PROMINENT TICKET SUBMISSION CONFIRMATION */}
      {submittedTicket && (
        <div
          role="presentation"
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
            aria-labelledby="submission-success-title"
            aria-describedby="submission-success-description"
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
              onClick={() => setSubmittedTicket(null)}
              aria-label="Close confirmation"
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
              SUBMISSION CONFIRMED
            </p>

            <h2
              id="submission-success-title"
              style={{
                color: "#0f172a",
                fontSize: "25px",
                fontWeight: 800,
                margin: "0 0 12px",
              }}
            >
              Ticket Submitted Successfully!
            </h2>

            <p
              id="submission-success-description"
              style={{
                color: "#64748b",
                fontSize: "14px",
                lineHeight: 1.7,
                marginBottom: "24px",
              }}
            >
              Your maintenance report has been received and recorded in
              FacilityFix.
            </p>

            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "13px",
                padding: "18px 12px",
                marginBottom: "18px",
              }}
            >
              <p
                style={{
                  color: "#64748b",
                  fontSize: "12px",
                  fontWeight: 700,
                  marginBottom: "9px",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                }}
              >
                Your Ticket Reference
              </p>

              <strong
                style={{
                  display: "block",
                  color: "#ea580c",
                  fontSize: "25px",
                  fontWeight: 800,
                  letterSpacing: "1px",
                  overflowWrap: "anywhere",
                }}
              >
                {submittedTicket.ticketNumber}
              </strong>
            </div>

            <p
              style={{
                color: "#475569",
                fontSize: "13px",
                lineHeight: 1.6,
                marginBottom: "22px",
              }}
            >
              Keep this reference number for tracking your maintenance report.
            </p>

            <Link
              className="text-link"
              to="/report/tickets"
              onClick={() => setSubmittedTicket(null)}
              style={{
                display: "block",
                width: "100%",
                boxSizing: "border-box",
                padding: "14px 18px",
                borderRadius: "10px",
                backgroundColor: "#ea580c",
                color: "#ffffff",
                textDecoration: "none",
                fontWeight: 700,
                fontSize: "14px",
              }}
            >
              View My Tickets →
            </Link>

            <button
              type="button"
              onClick={() => setSubmittedTicket(null)}
              style={{
                marginTop: "14px",
                padding: "10px",
                border: "none",
                background: "transparent",
                color: "#64748b",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default ReporterPage;
