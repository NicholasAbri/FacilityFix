import { API_URLS } from "../config/api";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

const API_URL = API_URLS.auth;

function LoginPage({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Login failed.");
      }

      onLogin(data.token, data.user, data.session);

      const destination = {
        manager: "/manager",
        reporter: "/report",
        repairer: "/repairer",
      };

      navigate(destination[data.user.role] || "/login", {
        replace: true,
      });
    } catch (err) {
      setError(err.message || "Could not connect to FacilityFix.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="form-section auth-section">
      <h2>Welcome back</h2>
      <p className="section-description">
        Log in to access your FacilityFix workspace.
      </p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="login-email">Email address</label>
        <input
          id="login-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label htmlFor="login-password">Password</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        <button type="submit" disabled={submitting}>
          {submitting ? "Logging in..." : "Log in"}
        </button>
      </form>

      {error && <p className="error-message">{error}</p>}

      <p className="auth-footer">
        Authorized to report an issue?{" "}
        <Link to="/register" className="text-link">
          Create your account
        </Link>
      </p>

      <p className="auth-footer">
        Already requested Reporter access?{" "}
        <Link to="/request-status" className="text-link">
          Check request status
        </Link>
      </p>
    </section>
  );
}

export default LoginPage;
