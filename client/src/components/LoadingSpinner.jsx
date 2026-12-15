import "./LoadingSpinner.css";

export default function LoadingSpinner({ label = "Loading", size = "medium" }) {
  return (
    <span className={`facility-spinner-wrap facility-spinner-${size}`} role="status" aria-label={label}>
      <span className="facility-spinner" aria-hidden="true" />
      <span className="facility-spinner-label">{label}</span>
    </span>
  );
}
