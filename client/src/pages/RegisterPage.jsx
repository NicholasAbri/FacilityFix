import { API_URLS } from "../config/api";
import { useState } from "react";
import { Link } from "react-router-dom";

const API_URL = API_URLS.auth;

function RegisterPage() {
  const [registrationType, setRegistrationType] = useState("reporter");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [message, setMessage] = useState("");
  const [successDestination, setSuccessDestination] = useState("/login");
  const [successLinkLabel, setSuccessLinkLabel] = useState("Go to login");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    setMessage("");
    setError("");
    setSubmitting(true);

    const isReporter = registrationType === "reporter";

    const endpoint = isReporter
      ? `${API_URL}/reporter-requests`
      : `${API_URL}/register`;

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim().replace(/\s+/g, " "),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Registration failed.");
      }

      const firstName = name.trim().split(/\s+/)[0] || "there";
      const canLogInNow =
        registrationType === "repairer" || data.registeredImmediately === true;

      setMessage(
        canLogInNow
          ? `Welcome to FacilityFix, ${firstName}. Your account is ready. You can now log in.`
          : `Welcome, ${firstName}. Your Reporter access request has been submitted for Manager approval.`,
      );

      setSuccessDestination(canLogInNow ? "/login" : "/request-status");
      setSuccessLinkLabel(
        canLogInNow ? "Go to login" : "Check request status",
      );

      setName("");
      setEmail("");
      setPassword("");
    } catch (err) {
      setError(err.message || "Could not connect to FacilityFix.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleRegistrationTypeChange(type) {
    setRegistrationType(type);
    setMessage("");
    setSuccessDestination("/login");
    setSuccessLinkLabel("Go to login");
    setError("");
    setName("");
    setEmail("");
    setPassword("");
  }

  return (
    <section className="form-section auth-section">
      <h2>
        {registrationType === "reporter"
          ? "Request Reporter Access"
          : "Repairer Registration"}
      </h2>

      <p className="section-description">
        {registrationType === "reporter"
          ? "Submit a request to access FacilityFix. Your account will be activated after the facility manager approves your request."
          : "Register using the email address and full name previously authorised by your facility manager."}
      </p>

      {/* REGISTRATION TYPE */}
      <div
        style={{
          display: "flex",
          gap: "10px",
          margin: "20px 0",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => handleRegistrationTypeChange("reporter")}
          aria-pressed={registrationType === "reporter"}
          disabled={submitting}
          style={{
            flex: 1,
            minWidth: "130px",
            padding: "11px 14px",
            borderRadius: "9px",
            border:
              registrationType === "reporter"
                ? "1px solid #ea580c"
                : "1px solid #e2e8f0",
            background: registrationType === "reporter" ? "#ea580c" : "#ffffff",
            color: registrationType === "reporter" ? "#ffffff" : "#475569",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Reporter
        </button>

        <button
          type="button"
          onClick={() => handleRegistrationTypeChange("repairer")}
          aria-pressed={registrationType === "repairer"}
          disabled={submitting}
          style={{
            flex: 1,
            minWidth: "130px",
            padding: "11px 14px",
            borderRadius: "9px",
            border:
              registrationType === "repairer"
                ? "1px solid #ea580c"
                : "1px solid #e2e8f0",
            background: registrationType === "repairer" ? "#ea580c" : "#ffffff",
            color: registrationType === "repairer" ? "#ffffff" : "#475569",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Repairer
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <label htmlFor="register-name">Full name</label>

        <input
          id="register-name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Enter your full name"
          maxLength={100}
          required
          disabled={submitting}
        />

        {registrationType === "repairer" && (
          <p className="field-help">
            Your name must match the name authorised by your facility manager.
            This is the name reporters will see when you are assigned to their
            maintenance tickets.
          </p>
        )}

        <label htmlFor="register-email">Email address</label>

        <input
          id="register-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Enter your email address"
          required
          disabled={submitting}
        />

        <label htmlFor="register-password">Create a password</label>

        <input
          id="register-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="At least 8 characters"
          required
          disabled={submitting}
        />

        {registrationType === "reporter" && (
          <p className="field-help">
            Your password will be securely stored. You can use it to log in once
            your access request has been approved by the manager.
          </p>
        )}

        <button type="submit" disabled={submitting}>
          {submitting
            ? "Submitting..."
            : registrationType === "reporter"
              ? "Send Access Request"
              : "Register as Repairer"}
        </button>
      </form>

      {message && (
        <p className="success-message" role="status">
          {message}{" "}
          <Link className="text-link" to={successDestination}>
            {successLinkLabel}
          </Link>
        </p>
      )}

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {registrationType === "reporter" && (
        <p className="auth-footer">
          Already submitted a request?{" "}
          <Link to="/request-status" className="text-link">
            Check request status
          </Link>
        </p>
      )}

      <p className="auth-footer">
        Already have an account?{" "}
        <Link to="/login" className="text-link">
          Log in
        </Link>
      </p>
    </section>
  );
}

export default RegisterPage;
