import { API_URLS } from "../config/api";
import { useState } from "react";
import { Link } from "react-router-dom";

const API_URL = API_URLS.auth;

function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function RequestStatusPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    setSubmitting(true);

    try {
      const response = await fetch(
        `${API_URL}/reporter-request-status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to check request status.");
      }

      setResult(data);
      setPassword("");
    } catch (err) {
      setError(err.message || "Could not connect to FacilityFix.");
    } finally {
      setSubmitting(false);
    }
  }

  const statusDetails = {
    pending: {
      title: "Your request is pending",
      description:
        "The facility manager has not reviewed your request yet. You do not need to submit another request. Check again later.",
      label: "Pending review",
    },
    approved: {
      title: "Your request has been approved",
      description:
        "Your Reporter account has been created. You can now sign in using the email and password associated with your account.",
      label: "Approved",
    },
    rejected: {
      title: "Your request was not approved",
      description:
        "Your access request was reviewed and rejected. Please contact the facility manager if you need more information.",
      label: "Rejected",
    },
  };

  const details = result ? statusDetails[result.status] : null;

  return (
    <section className="form-section auth-section">
      <h2>Check Reporter Access Status</h2>
      <p className="section-description">
        Enter the same email address and password you used when requesting
        access. Your details are checked securely before the status is shown.
      </p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="request-status-email">Email address</label>
        <input
          id="request-status-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Enter the email used in your request"
          required
          disabled={submitting || Boolean(result)}
        />

        <label htmlFor="request-status-password">Password</label>
        <input
          id="request-status-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter the password used in your request"
          minLength={8}
          maxLength={72}
          required={!result}
          disabled={submitting || Boolean(result)}
        />

        {!result && (
          <button type="submit" disabled={submitting}>
            {submitting ? "Checking..." : "Check Status"}
          </button>
        )}
      </form>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {details && (
        <div className={`request-status-result ${result.status}`} role="status">
          <span className="request-status-label">{details.label}</span>
          <h3>{details.title}</h3>
          <p>{details.description}</p>

          {result.createdAt && (
            <p className="request-status-date">
              Submitted: {formatDate(result.createdAt)}
            </p>
          )}

          {result.reviewedAt && (
            <p className="request-status-date">
              Reviewed: {formatDate(result.reviewedAt)}
            </p>
          )}

          {result.status === "approved" ? (
            <Link to="/login" className="request-status-action">
              Proceed to login
            </Link>
          ) : (
            <button
              type="button"
              className="refresh-button"
              onClick={() => setResult(null)}
            >
              Check again
            </button>
          )}
        </div>
      )}

      <p className="auth-footer">
        <Link to="/register" className="text-link">
          Back to registration
        </Link>
        {" · "}
        <Link to="/login" className="text-link">
          Log in
        </Link>
      </p>
    </section>
  );
}

export default RequestStatusPage;
