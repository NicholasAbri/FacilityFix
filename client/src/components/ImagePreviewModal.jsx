import { useRef, useState } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

function ImagePreviewModal({ image, onClose }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);

  if (!image) return null;

  function clampPan(x, y, scale = zoom) {
    const viewport = viewportRef.current;
    const previewImage = imageRef.current;

    if (!viewport || !previewImage || scale <= 1) {
      return { x: 0, y: 0 };
    }

    // The image is centred in the viewport. Allow dragging only as far as
    // its scaled edges, so users cannot lose the entire photo off-screen.
    const maxX = Math.max(
      0,
      (previewImage.offsetWidth * scale - viewport.clientWidth) / 2,
    );
    const maxY = Math.max(
      0,
      (previewImage.offsetHeight * scale - viewport.clientHeight) / 2,
    );

    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  }

  function updateZoom(nextZoom) {
    const boundedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));

    setZoom(boundedZoom);
    setPan((current) => clampPan(current.x, current.y, boundedZoom));

    if (boundedZoom <= 1) {
      dragRef.current = null;
      setDragging(false);
    }
  }

  function zoomOut() {
    updateZoom(zoom - ZOOM_STEP);
  }

  function zoomIn() {
    updateZoom(zoom + ZOOM_STEP);
  }

  function resetZoom() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragRef.current = null;
    setDragging(false);
  }

  function handlePointerDown(event) {
    if (zoom <= 1) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    event.preventDefault();

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function handlePointerMove(event) {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    event.preventDefault();

    setPan(
      clampPan(
        drag.originX + event.clientX - drag.startX,
        drag.originY + event.clientY - drag.startY,
      ),
    );
  }

  function stopDragging(event) {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    dragRef.current = null;
    setDragging(false);
  }

  function handleClose() {
    resetZoom();
    onClose();
  }

  return (
    <div
      className="ticket-image-preview-backdrop"
      role="presentation"
      onClick={handleClose}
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
              disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
            >
              Reset
            </button>

            <button
              type="button"
              className="ticket-image-preview-close"
              onClick={handleClose}
              aria-label="Close image preview"
            >
              Close ✕
            </button>
          </div>
        </div>

        <div
          ref={viewportRef}
          className={`ticket-image-preview-viewport ${zoom > 1 ? "is-zoomed" : ""} ${dragging ? "is-dragging" : ""}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
          onLostPointerCapture={stopDragging}
          style={{ touchAction: zoom > 1 ? "none" : "auto" }}
          aria-label={
            zoom > 1
              ? "Zoomed image. Drag to move around the photo."
              : "Image preview"
          }
        >
          <img
            ref={imageRef}
            className="ticket-image-preview-image"
            src={image.photoUrl}
            alt={`Full maintenance issue photo for ${image.ticketNumber}`}
            draggable="false"
            onDragStart={(event) => event.preventDefault()}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            }}
          />
        </div>

        <p className="ticket-image-preview-hint">
          {zoom > 1
            ? "Drag the photo to move around. Use + or − to adjust zoom."
            : "Use + or − to zoom in. Drag the photo after zooming to inspect details."}
        </p>
      </div>
    </div>
  );
}

export default ImagePreviewModal;
