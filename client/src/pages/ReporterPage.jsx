import { API_URLS } from "../config/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { invalidateSessionCache } from "../utils/sessionCache";
import { Camera, ImagePlus } from "lucide-react";
import FacilityLocationSelector from "../components/FacilityLocationSelector";

const API_URL = API_URLS.tickets;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

const IMAGE_TYPE_BY_EXTENSION = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const PHOTO_DRAFT_DB_NAME = "facilityfix-reporter-photo-draft";
const PHOTO_DRAFT_STORE_NAME = "drafts";
const PHOTO_DRAFT_KEY = "selected-photo";
const PHOTO_DRAFT_MAX_AGE = 30 * 60 * 1000;

function openPhotoDraftDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Photo draft storage is unavailable."));
      return;
    }

    const request = window.indexedDB.open(PHOTO_DRAFT_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PHOTO_DRAFT_STORE_NAME)) {
        database.createObjectStore(PHOTO_DRAFT_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open photo draft storage."));
  });
}

async function saveReporterPhotoDraft(file, uploadedPhoto = null) {
  const database = await openPhotoDraftDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(PHOTO_DRAFT_STORE_NAME, "readwrite");
      transaction.objectStore(PHOTO_DRAFT_STORE_NAME).put({
        blob: file,
        name: file.name,
        type: file.type,
        lastModified: file.lastModified,
        photoUrl: uploadedPhoto?.photoUrl || "",
        photoPublicId: uploadedPhoto?.photoPublicId || "",
        savedAt: Date.now(),
      }, PHOTO_DRAFT_KEY);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not save the photo draft."));
      transaction.onabort = () => reject(transaction.error || new Error("Photo draft save was interrupted."));
    });
  } finally {
    database.close();
  }
}

async function readReporterPhotoDraft() {
  const database = await openPhotoDraftDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(PHOTO_DRAFT_STORE_NAME, "readonly");
      const request = transaction.objectStore(PHOTO_DRAFT_STORE_NAME).get(PHOTO_DRAFT_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Could not restore the photo draft."));
    });
  } finally {
    database.close();
  }
}

async function clearReporterPhotoDraft() {
  const database = await openPhotoDraftDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(PHOTO_DRAFT_STORE_NAME, "readwrite");
      transaction.objectStore(PHOTO_DRAFT_STORE_NAME).delete(PHOTO_DRAFT_KEY);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not clear the photo draft."));
      transaction.onabort = () => reject(transaction.error || new Error("Photo draft cleanup was interrupted."));
    });
  } finally {
    database.close();
  }
}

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
  const [photoPreviewUnavailable, setPhotoPreviewUnavailable] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [uploadedPhoto, setUploadedPhoto] = useState(null);
  const [photoUploadStatus, setPhotoUploadStatus] = useState("idle");
  const [photoUploadError, setPhotoUploadError] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadProgressDeterminate, setUploadProgressDeterminate] = useState(true);
  const [error, setError] = useState("");
  const [submittedTicket, setSubmittedTicket] = useState(null);

  const photoInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const previewReaderRef = useRef(null);
  const photoPreviewRequestRef = useRef(0);
  const photoUploadRequestRef = useRef({ id: 0, xhr: null });

  const uploadReporterPhoto = useCallback((file) => {
    const requestId = photoUploadRequestRef.current.id + 1;
    const previousRequest = photoUploadRequestRef.current.xhr;

    photoUploadRequestRef.current = { id: requestId, xhr: null };
    if (previousRequest && previousRequest.readyState !== XMLHttpRequest.DONE) {
      previousRequest.abort();
    }

    setUploadedPhoto(null);
    setPhotoUploadStatus("uploading");
    setPhotoUploadError("");
    setUploadProgress(0);
    setUploadProgressDeterminate(true);

    const formData = new FormData();
    formData.append("photo", file);

    const request = new XMLHttpRequest();
    photoUploadRequestRef.current.xhr = request;
    request.open("POST", `${API_URL}/photo`);
    request.setRequestHeader("Authorization", `Bearer ${token}`);

    const isCurrentRequest = () => photoUploadRequestRef.current.id === requestId;

    request.upload.addEventListener("progress", (progressEvent) => {
      if (!isCurrentRequest()) return;

      if (!progressEvent.lengthComputable || progressEvent.total <= 0) {
        setUploadProgressDeterminate(false);
        return;
      }

      setUploadProgressDeterminate(true);
      setUploadProgress(Math.min(
        99,
        Math.round((progressEvent.loaded / progressEvent.total) * 100),
      ));
    });

    request.addEventListener("load", () => {
      if (!isCurrentRequest()) return;

      let responseData;
      try {
        responseData = request.responseText ? JSON.parse(request.responseText) : {};
      } catch {
        setPhotoUploadStatus("error");
        setPhotoUploadError("The server returned an invalid photo upload response.");
        return;
      }

      if (request.status < 200 || request.status >= 300) {
        setPhotoUploadStatus("error");
        setPhotoUploadError(responseData.message || "The photo could not be uploaded. Please try again.");
        return;
      }

      if (!responseData.photoUrl || !responseData.photoPublicId) {
        setPhotoUploadStatus("error");
        setPhotoUploadError("The server did not confirm the uploaded photo. Please try again.");
        return;
      }

      const uploaded = {
        photoUrl: responseData.photoUrl,
        photoPublicId: responseData.photoPublicId,
      };

      // Cloudinary converts HEIC/HEIF camera uploads to JPG. Use that
      // browser-friendly image for the preview instead of the original file.
      if (previewReaderRef.current?.readyState === FileReader.LOADING) {
        previewReaderRef.current.abort();
      }
      previewReaderRef.current = null;
      photoPreviewRequestRef.current += 1;
      setPhotoPreview(responseData.photoUrl);
      setPhotoPreviewUnavailable(false);

      setUploadedPhoto(uploaded);
      setUploadProgress(100);
      setUploadProgressDeterminate(true);
      setPhotoUploadStatus("complete");
      saveReporterPhotoDraft(file, uploaded).catch(() => {});
    });

    request.addEventListener("error", () => {
      if (!isCurrentRequest()) return;
      setPhotoUploadStatus("error");
      setPhotoUploadError("Photo upload failed. Check your connection and try again.");
    });

    request.addEventListener("abort", () => {
      if (!isCurrentRequest()) return;
      setPhotoUploadStatus("error");
      setPhotoUploadError("Photo upload was interrupted. Please try again.");
    });

    request.send(formData);
  }, [token]);

  const deleteReporterPhotoUpload = useCallback((photoPublicId) => {
    if (!photoPublicId) return;

    fetch(`${API_URL}/photo`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ photoPublicId }),
    }).catch(() => {});
  }, [token]);

  // Restore a recently captured photo if the mobile browser recreates this page
  // while returning from the native camera app.
  useEffect(() => {
    let cancelled = false;
    const restoreRequest = photoPreviewRequestRef.current;

    readReporterPhotoDraft()
      .then((draft) => {
        if (
          cancelled ||
          !draft ||
          photoPreviewRequestRef.current !== restoreRequest
        ) {
          return;
        }

        if (
          !draft.blob ||
          !draft.savedAt ||
          Date.now() - draft.savedAt > PHOTO_DRAFT_MAX_AGE
        ) {
          if (draft.photoPublicId) {
            deleteReporterPhotoUpload(draft.photoPublicId);
          }
          clearReporterPhotoDraft().catch(() => {});
          return;
        }

        const restoredFile = new File([draft.blob], draft.name || "maintenance-photo", {
          type: draft.type || draft.blob.type || "application/octet-stream",
          lastModified: draft.lastModified || Date.now(),
        });
        const currentRequest = ++photoPreviewRequestRef.current;

        setPhoto(restoredFile);
        if (draft.photoUrl && draft.photoPublicId) {
          const savedUpload = {
            photoUrl: draft.photoUrl,
            photoPublicId: draft.photoPublicId,
          };
          setUploadedPhoto(savedUpload);
          setPhotoUploadStatus("complete");
          setUploadProgress(100);
          setPhotoPreview(draft.photoUrl);
          setPhotoPreviewUnavailable(false);
        } else {
          uploadReporterPhoto(restoredFile);
          setPhotoPreview("");
          setPhotoPreviewUnavailable(false);

          const reader = new FileReader();
          previewReaderRef.current = reader;
          reader.onload = () => {
            if (
              !cancelled &&
              photoPreviewRequestRef.current === currentRequest
            ) {
              if (typeof reader.result === "string") {
                setPhotoPreview(reader.result);
              } else {
                setPhotoPreviewUnavailable(true);
              }
            }
          };
          reader.onerror = () => {
            if (
              !cancelled &&
              photoPreviewRequestRef.current === currentRequest
            ) {
              setPhotoPreviewUnavailable(true);
            }
          };
          reader.readAsDataURL(restoredFile);
        }
      })
      .catch(() => {
        // The form remains usable if this browser does not support draft storage.
      });

    return () => {
      cancelled = true;
      photoPreviewRequestRef.current += 1;
      if (previewReaderRef.current?.readyState === FileReader.LOADING) {
        previewReaderRef.current.abort();
      }
    };
  }, [deleteReporterPhotoUpload, uploadReporterPhoto]);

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

  // Handle photo selection, including HEIC images returned by some phone cameras.
  function handlePhotoChange(event) {
    const selectedFile = event.currentTarget.files?.[0];

    setError("");

    if (!selectedFile) return;

    const extension = selectedFile.name.toLowerCase().split(".").pop();
    const inferredType = IMAGE_TYPE_BY_EXTENSION[extension];
    const declaredType = (selectedFile.type || "").toLowerCase();
    const selectedType = ALLOWED_IMAGE_TYPES.includes(declaredType)
      ? declaredType
      : ["", "application/octet-stream"].includes(declaredType)
        ? inferredType || ""
        : declaredType;

    if (!ALLOWED_IMAGE_TYPES.includes(selectedType)) {
      removePhoto();
      event.currentTarget.value = "";
      setError("Please select a JPG, PNG, WebP, HEIC or HEIF image.");
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      removePhoto();
      event.currentTarget.value = "";
      setError("The photo must not exceed 5 MB.");
      return;
    }

    const uploadFile = selectedFile.type === selectedType
      ? selectedFile
      : new File([selectedFile], selectedFile.name, {
          type: selectedType,
          lastModified: selectedFile.lastModified,
        });

    photoPreviewRequestRef.current += 1;
    const currentRequest = photoPreviewRequestRef.current;

    if (previewReaderRef.current?.readyState === FileReader.LOADING) {
      previewReaderRef.current.abort();
    }

    const previousUpload = uploadedPhoto;
    const previousRequest = photoUploadRequestRef.current.xhr;
    photoUploadRequestRef.current.id += 1;
    photoUploadRequestRef.current.xhr = null;
    if (previousRequest && previousRequest.readyState !== XMLHttpRequest.DONE) {
      previousRequest.abort();
    }
    if (previousUpload?.photoPublicId) {
      deleteReporterPhotoUpload(previousUpload.photoPublicId);
    }

    setUploadedPhoto(null);
    setPhoto(uploadFile);
    setPhotoPreview("");
    setPhotoPreviewUnavailable(false);
    setPhotoUploadStatus("uploading");
    setPhotoUploadError("");
    setUploadProgress(0);
    setUploadProgressDeterminate(true);

    // Save the captured file locally so it survives a mobile camera hand-off.
    saveReporterPhotoDraft(uploadFile).catch(() => {});

    const reader = new FileReader();
    previewReaderRef.current = reader;

    reader.onload = () => {
      if (photoPreviewRequestRef.current !== currentRequest) return;

      if (typeof reader.result === "string") {
        setPhotoPreview(reader.result);
      } else {
        setPhotoPreviewUnavailable(true);
      }
    };

    reader.onerror = () => {
      if (photoPreviewRequestRef.current === currentRequest) {
        setPhotoPreviewUnavailable(true);
      }
    };

    reader.readAsDataURL(uploadFile);

    // Upload to Cloudinary immediately after capture/selection, before ticket submission.
    uploadReporterPhoto(uploadFile);
  }

  // Remove the selected photo and its unsubmitted Cloudinary draft.
  function removePhoto() {
    photoPreviewRequestRef.current += 1;

    if (previewReaderRef.current?.readyState === FileReader.LOADING) {
      previewReaderRef.current.abort();
    }

    previewReaderRef.current = null;

    const currentRequest = photoUploadRequestRef.current;
    photoUploadRequestRef.current = { id: currentRequest.id + 1, xhr: null };
    if (currentRequest.xhr && currentRequest.xhr.readyState !== XMLHttpRequest.DONE) {
      currentRequest.xhr.abort();
    }

    if (uploadedPhoto?.photoPublicId) {
      deleteReporterPhotoUpload(uploadedPhoto.photoPublicId);
    }

    clearReporterPhotoDraft().catch(() => {});
    setPhoto(null);
    setPhotoPreview("");
    setPhotoPreviewUnavailable(false);
    setUploadedPhoto(null);
    setPhotoUploadStatus("idle");
    setPhotoUploadError("");
    setUploadProgress(0);
    setUploadProgressDeterminate(true);

    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }
    if (cameraInputRef.current) {
      cameraInputRef.current.value = "";
    }
  }

  // Submit the ticket and optional photo.
  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    setSubmittedTicket(null);

    if (photo && (!uploadedPhoto || photoUploadStatus !== "complete")) {
      setError(
        photoUploadStatus === "uploading"
          ? "Please wait for the photo upload to finish."
          : "Please retry the photo upload before submitting this ticket.",
      );
      return;
    }

    setSubmitting(true);

    try {
      const formData = new FormData();

      Object.entries(locationSelection).forEach(([key, value]) => {
        formData.append(key, value);
      });
      formData.append("description", form.description);
      formData.append("urgency", form.urgency);

      if (uploadedPhoto) {
        formData.append("photoPublicId", uploadedPhoto.photoPublicId);
        formData.append("photoUrl", uploadedPhoto.photoUrl);
      }

      // The photo has already been uploaded after capture; this request submits the ticket.
      const { response, data } = await new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", API_URL);
        request.setRequestHeader("Authorization", `Bearer ${token}`);

        request.addEventListener("load", () => {
          let responseData;
          try {
            responseData = request.responseText
              ? JSON.parse(request.responseText)
              : {};
          } catch {
            reject(new Error("The server returned an invalid response."));
            return;
          }
          resolve({ response: request, data: responseData });
        });

        request.addEventListener("error", () => {
          reject(new Error("Ticket submission failed. Check your connection and try again."));
        });
        request.addEventListener("abort", () => {
          reject(new Error("Ticket submission was interrupted. Please try again."));
        });
        request.send(formData);
      });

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

      // Clear the local draft without deleting the photo now attached to the ticket.
      photoPreviewRequestRef.current += 1;
      clearReporterPhotoDraft().catch(() => {});
      setPhoto(null);
      setPhotoPreview("");
      setPhotoPreviewUnavailable(false);
      setUploadedPhoto(null);
      setPhotoUploadStatus("idle");
      setPhotoUploadError("");
      setUploadProgress(0);
      setUploadProgressDeterminate(true);
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";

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
      <div className="reporter-form-heading">
        <div>
          <p className="eyebrow">NEW MAINTENANCE REPORT</p>
          <h2>Report a maintenance issue</h2>
          <p className="section-description">
            Tell us what needs attention, where it happened and how urgently it
            needs to be handled.
          </p>
        </div>
      </div>

      <form className="reporter-ticket-form" onSubmit={handleSubmit}>
        <section className="reporter-form-block reporter-form-location-block">
          <div className="reporter-form-block-heading">
            <span className="reporter-form-step">01</span>
            <div>
              <h3>Issue location</h3>
              <p>Choose the facility area where the issue occurred.</p>
            </div>
          </div>

          <FacilityLocationSelector
            token={token}
            value={locationSelection}
            onChange={setLocationSelection}
            disabled={submitting}
          />
        </section>

        <section className="reporter-form-block">
          <div className="reporter-form-block-heading">
            <span className="reporter-form-step">02</span>
            <div>
              <h3>Describe the issue</h3>
              <p>Include the problem and any details that may help resolve it.</p>
            </div>
          </div>

          <label htmlFor="description">Issue description</label>
          <textarea
            id="description"
            name="description"
            value={form.description}
            onChange={handleChange}
            placeholder="Describe what is wrong..."
            rows={5}
            required
            disabled={submitting}
          />
        </section>

        <section className="reporter-form-block">
          <div className="reporter-form-block-heading">
            <span className="reporter-form-step">03</span>
            <div>
              <h3>How urgent is it?</h3>
              <p>Choose the level of attention this issue needs.</p>
            </div>
          </div>

          <fieldset className="reporter-urgency-options" disabled={submitting}>
            <legend className="visually-hidden">Issue urgency</legend>
            {[
              {
                value: "Not urgent",
                label: "Not urgent",
                description: "Routine maintenance",
              },
              {
                value: "Needs attention soon",
                label: "Needs attention soon",
                description: "Should be addressed soon",
              },
              {
                value: "Urgent",
                label: "Urgent",
                description: "Requires prompt attention",
              },
            ].map((option) => (
              <label
                className={"reporter-urgency-option" + (form.urgency === option.value ? " is-selected" : "")}
                key={option.value}
              >
                <input
                  type="radio"
                  name="urgency"
                  value={option.value}
                  checked={form.urgency === option.value}
                  onChange={handleChange}
                />
                <span className="reporter-urgency-option-copy">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
              </label>
            ))}
          </fieldset>
        </section>

        <section className="reporter-form-block reporter-photo-block">
          <div className="reporter-form-block-heading">
            <span className="reporter-form-step">04</span>
            <div>
              <h3>Supporting photo <span>(optional)</span></h3>
              <p>Add an image to help explain the issue. You can choose an existing photo or take a new one.</p>
            </div>
          </div>

          <input
            ref={photoInputRef}
            id="ticket-photo"
            className="reporter-hidden-file-input"
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
            onChange={handlePhotoChange}
            disabled={submitting}
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            ref={cameraInputRef}
            id="ticket-camera"
            className="reporter-hidden-file-input"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoChange}
            disabled={submitting}
            tabIndex={-1}
            aria-hidden="true"
          />

          {!photo ? (
            <div className="reporter-photo-actions">
              <button
                type="button"
                className="reporter-photo-source-button"
                onClick={() => photoInputRef.current?.click()}
                disabled={submitting}
              >
                <ImagePlus size={17} aria-hidden="true" />
                Choose from device
              </button>
              <button
                type="button"
                className="reporter-photo-source-button reporter-photo-camera-button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={submitting}
              >
                <Camera size={17} aria-hidden="true" />
                Take a photo
              </button>
            </div>
          ) : (
            <div className="photo-preview reporter-photo-preview">
              {photoPreviewUnavailable ? (
                <div className="reporter-photo-preview-fallback" role="status">
                  Photo selected. This browser cannot display its preview, but the image will still be uploaded.
                </div>
              ) : photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Preview of the selected maintenance issue"
                  onError={() => setPhotoPreviewUnavailable(true)}
                />
              ) : (
                <div className="reporter-photo-preview-fallback" role="status">
                  Preparing photo preview...
                </div>
              )}
              <div className="photo-preview-details">
                <span>{photo.name}</span>
                <small>{(photo.size / (1024 * 1024)).toFixed(2)} MB · Maximum 5 MB</small>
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
          {photo && photoUploadStatus !== "idle" && (
            <div className="reporter-upload-progress" role="status" aria-live="polite">
              <div className="reporter-upload-progress-heading">
                <span>
                  {photoUploadStatus === "complete"
                    ? "Photo uploaded"
                    : photoUploadStatus === "error"
                      ? "Photo upload failed"
                      : "Uploading photo"}
                </span>
                <strong>
                  {photoUploadStatus === "complete"
                    ? "100%"
                    : photoUploadStatus === "error"
                      ? "Retry"
                      : uploadProgressDeterminate
                        ? `${uploadProgress}%`
                        : "Uploading…"}
                </strong>
              </div>
              <div
                className="reporter-upload-progress-track"
                role="progressbar"
                aria-label="Photo upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  photoUploadStatus === "complete"
                    ? 100
                    : uploadProgressDeterminate
                      ? uploadProgress
                      : undefined
                }
                aria-valuetext={
                  photoUploadStatus === "complete"
                    ? "100% uploaded"
                    : uploadProgressDeterminate
                      ? `${uploadProgress}% uploaded`
                      : "Upload in progress"
                }
              >
                <div
                  className={
                    "reporter-upload-progress-fill" +
                    (uploadProgressDeterminate ? "" : " reporter-upload-progress-fill--indeterminate")
                  }
                  style={
                    uploadProgressDeterminate
                      ? { width: `${photoUploadStatus === "complete" ? 100 : uploadProgress}%` }
                      : undefined
                  }
                />
              </div>
              <small>
                {photoUploadStatus === "complete"
                  ? "Photo is ready to be attached to your ticket."
                  : photoUploadStatus === "error"
                    ? photoUploadError
                    : "Uploading your photo now. You can submit the ticket when this finishes."}
              </small>
              {photoUploadStatus === "error" && (
                <button
                  type="button"
                  className="reporter-photo-source-button"
                  onClick={() => uploadReporterPhoto(photo)}
                  disabled={submitting}
                >
                  Retry photo upload
                </button>
              )}
            </div>
          )}
          <p className="reporter-photo-help">JPG, PNG, WebP, HEIC or HEIF · Maximum file size: 5 MB.</p>
          <p className="reporter-photo-help">On supported phones, “Take a photo” opens your rear camera.</p>
        </section>

        <div className="reporter-form-submit">
          <button
            type="submit"
            disabled={submitting || (Boolean(photo) && photoUploadStatus !== "complete")}
          >
            {submitting ? "Submitting..." : "Submit ticket"}
          </button>
        </div>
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
