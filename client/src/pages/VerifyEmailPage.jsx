import { API_URLS } from "../config/api";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

function VerifyEmailPage({ onUserUpdated, isSignedIn }) {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState(token ? "ready" : "error");
  const [message, setMessage] = useState(
    token
      ? "Confirm this change to make your new email address active."
      : "This email verification link is invalid or incomplete.",
  );

  async function handleVerify() {
    if (!token || status === "loading") return;

    setStatus("loading");
    setMessage("Verifying your new email address...");

    try {
      const response = await fetch(
        `${API_URLS.base}/profile/verify-email`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        },
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to verify this email address.");
      }

      if (data.user) onUserUpdated?.(data.user);
      setStatus("success");
      setMessage(data.message || "Your email address has been verified.");
    } catch (error) {
      setStatus("error");
      setMessage(error.message || "Unable to verify this email address.");
    }
  }

  return (
    <section className={`verify-email-card ${status}`}>
      <p className="eyebrow">FACILITYFIX ACCOUNT</p>
      <h2>
        {status === "loading"
          ? "Verifying email"
          : status === "success"
            ? "Email verified"
            : status === "ready"
              ? "Confirm your new email"
              : "Verification unsuccessful"}
      </h2>
      <p role={status === "error" ? "alert" : "status"}>{message}</p>

      {status === "ready" && (
        <button
          type="button"
          className="profile-primary-button"
          onClick={handleVerify}
        >
          Confirm email address
        </button>
      )}

      {status !== "loading" && status !== "ready" && (
        <Link
          className="request-status-action"
          to={isSignedIn ? "/profile" : "/login"}
        >
          {isSignedIn ? "Return to My Profile" : "Go to login"}
        </Link>
      )}
    </section>
  );
}

export default VerifyEmailPage;
