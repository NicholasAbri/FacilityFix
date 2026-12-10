import { useState } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

function ImagePreviewModal({ image, onClose }) {
  const [zoom, setZoom] = useState(1);

  if (!image) return null;

  function zoomOut() {
    setZoom((current) => Math.max(MIN_ZOOM, current - ZOOM_STEP));
  }

  function zoomIn() {
    setZoom((current) => Math.min(MAX_ZOOM, current + ZOOM_STEP));
  }

  function resetZoom() {
    setZoom(1);
  }

  return (
    <div
      className="ticket-image-preview-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="ticket-image-preview-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Photo for ${image.ticketNumber}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ticket-image-preview-header">
          <strong>{image.ticketNumber}</strong>

          <div className="ticket-image-preview-controls">
            <button
              type="button"
              onClick={zoomOut}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              title="Zoom out"
            >
              −
            </button>

            <span className="ticket-image-preview-zoom-level" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={zoomIn}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              title="Zoom in"
            >
              +
            </button>

            <button
              type="button"
              className="ticket-image-preview-reset"
              onClick={resetZoom}
              disabled={zoom === 1}
            >
              Reset
            </button>

            <button
              type="button"
              className="ticket-image-preview-close"
              onClick={onClose}
              aria-label="Close image preview"
            >
              Close ✕
            </button>
          </div>
        </div>

        <div className="ticket-image-preview-viewport">
          <img
            className="ticket-image-preview-image"
            src={image.photoUrl}
            alt={`Full maintenance issue photo for ${image.ticketNumber}`}
            style={{
              width: `${zoom * 100}%`,
              maxWidth: zoom === 1 ? "100%" : "none",
              maxHeight: zoom === 1 ? "78vh" : "none",
            }}
          />
        </div>

        <p className="ticket-image-preview-hint">
          Use + and − to zoom. Scroll the image to inspect details.
        </p>
      </div>
    </div>
  );
}

export default ImagePreviewModal;
