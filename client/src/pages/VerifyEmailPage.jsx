import { API_URLS } from "../config/api";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

function VerifyEmailPage({ onUserUpdated, isSignedIn }) {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("Verifying your new email address...");

  useEffect(() => {
    const controller = new AbortController();
    const token = searchParams.get("token") || "";

    async function verifyEmail() {
      if (!token) {
        setStatus("error");
        setMessage("This email verification link is invalid or incomplete.");
        return;
      }

      try {
        const response = await fetch(
          `${API_URLS.base}/profile/verify-email?token=${encodeURIComponent(token)}`,
          { signal: controller.signal },
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to verify this email address.");
        }

        if (data.user) onUserUpdated?.(data.user);
        setStatus("success");
        setMessage(data.message || "Your email address has been verified.");
      } catch (error) {
        if (error.name === "AbortError") return;
        setStatus("error");
        setMessage(error.message || "Unable to verify this email address.");
      }
    }

    verifyEmail();
    return () => controller.abort();
  }, [searchParams, onUserUpdated]);

  return (
    <section className={`verify-email-card ${status}`}>
      <p className="eyebrow">FACILITYFIX ACCOUNT</p>
      <h2>
        {status === "loading"
          ? "Verifying email"
          : status === "success"
            ? "Email verified"
            : "Verification unsuccessful"}
      </h2>
      <p role={status === "error" ? "alert" : "status"}>{message}</p>

      {status !== "loading" && (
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
