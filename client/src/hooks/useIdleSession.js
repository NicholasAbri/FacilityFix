import { useCallback, useEffect, useRef, useState } from "react";
import { API_URLS } from "../config/api";

const DEFAULT_WARNING_BEFORE_MS = 2 * 60 * 1000;
const ACTIVITY_THROTTLE_MS = 20 * 1000;

function expiryStorageKey(sessionId) {
  return `facilityfix_idle_expiry_${sessionId}`;
}

function readSharedExpiry(key, fallback) {
  try {
    const stored = Number(localStorage.getItem(key));
    return Number.isFinite(stored) && stored > 0
      ? Math.max(stored, fallback)
      : fallback;
  } catch {
    return fallback;
  }
}

function writeSharedExpiry(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // The in-memory deadline still protects this tab if storage is unavailable.
  }
}

export default function useIdleSession({
  token,
  sessionId,
  idleExpiresAt,
  serverClockOffsetMs = 0,
  warningBeforeMs = DEFAULT_WARNING_BEFORE_MS,
  onExpire,
}) {
  const warningThresholdMs =
    Number.isFinite(warningBeforeMs) && warningBeforeMs > 0
      ? warningBeforeMs
      : DEFAULT_WARNING_BEFORE_MS;
  const [warningVisible, setWarningVisible] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [isExtending, setIsExtending] = useState(false);
  const [extendError, setExtendError] = useState("");
  const activityHandler = useRef(null);

  useEffect(() => {
    if (!token) {
      activityHandler.current = null;
      return undefined;
    }

    if (!sessionId) {
      onExpire("Your session needs to be refreshed. Please sign in again.");
      return undefined;
    }

    let expired = false;
    let lastActivitySentAt = 0;
    let pendingRequest = null;
    let clockOffset = Number.isFinite(serverClockOffsetMs)
      ? serverClockOffsetMs
      : 0;

    const key = expiryStorageKey(sessionId);
    const fallbackExpiry = Date.parse(idleExpiresAt) || 0;
    let currentExpiry = readSharedExpiry(key, fallbackExpiry);
    const warningVisibleRef = { current: false };

    if (currentExpiry > 0) writeSharedExpiry(key, currentExpiry);

    const serverNow = () => Date.now() + clockOffset;

    const expire = (message) => {
      if (expired) return;
      expired = true;

      try {
        localStorage.removeItem(key);
      } catch {
        // Local sign-out still proceeds if storage is unavailable.
      }

      warningVisibleRef.current = false;
      setWarningVisible(false);
      setSecondsRemaining(0);
      setIsExtending(false);
      setExtendError("");
      onExpire(message);
    };

    const syncDeadline = () => {
      if (expired) return;

      const sharedExpiry = readSharedExpiry(key, currentExpiry);
      if (sharedExpiry > currentExpiry) currentExpiry = sharedExpiry;

      const remaining = currentExpiry - serverNow();
      if (remaining <= 0) {
        expire("You were signed out after 30 minutes of inactivity. Please sign in again.");
        return;
      }

      const nextSeconds = Math.ceil(remaining / 1000);
      const shouldWarn = remaining <= warningThresholdMs;

      setSecondsRemaining(nextSeconds);
      warningVisibleRef.current = shouldWarn;
      setWarningVisible(shouldWarn);
    };

    async function sendActivityRequest() {
      let response;

      const controller = new AbortController();
      const requestTimeout = window.setTimeout(() => controller.abort(), 10000);

      try {
        response = await fetch(`${API_URLS.auth}/session/activity`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
      } catch (error) {
        if (error.name === "AbortError") {
          throw new Error(
            "The server took too long to respond. Check your connection and try again.",
            { cause: error },
          );
        }

        throw new Error(
          "FacilityFix could not reach the server. Check your connection and try again.",
          { cause: error },
        );
      } finally {
        window.clearTimeout(requestTimeout);
      }

      if (response.status === 401) {
        expire("Your session has ended. Please sign in again.");
        return false;
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.message || "Your session could not be extended. Please try again.",
        );
      }

      const nextExpiry = Date.parse(data.session?.idleExpiresAt || "");
      if (!Number.isFinite(nextExpiry) || nextExpiry <= 0) {
        throw new Error("The server returned an invalid session expiry. Please try again.");
      }

      const serverTime = Date.parse(data.session?.serverTime || "");
      if (Number.isFinite(serverTime)) {
        clockOffset = serverTime - Date.now();
        try {
          sessionStorage.setItem(
            "facilityfix_server_clock_offset_ms",
            String(clockOffset),
          );
        } catch {
          // The current tab retains the corrected offset in memory.
        }
      }

      currentExpiry = nextExpiry;
      writeSharedExpiry(key, nextExpiry);
      warningVisibleRef.current = false;
      setWarningVisible(false);
      setExtendError("");
      return true;
    }

    async function recordActivity(force = false) {
      if (expired) return false;

      if (force) {
        setIsExtending(true);
        setExtendError("");
      }

      try {
        if (document.hidden) {
          if (force) {
            setExtendError("Return to this FacilityFix tab before extending your session.");
          }
          return false;
        }

        // A manual confirmation waits for any automatic activity request already
        // in flight. It retries when that request failed instead of silently doing nothing.
        if (pendingRequest) {
          if (!force) return false;

          const previousRequest = pendingRequest;
          let previousSucceeded = false;

          try {
            previousSucceeded = await previousRequest;
          } catch {
            previousSucceeded = false;
          }

          if (previousSucceeded || expired) return previousSucceeded;
          if (pendingRequest === previousRequest) pendingRequest = null;
        }

        const now = serverNow();
        const remaining = currentExpiry - now;

        if (remaining <= 0) {
          expire("You were signed out after 30 minutes of inactivity. Please sign in again.");
          return false;
        }

        if (
          !force &&
          now - lastActivitySentAt < ACTIVITY_THROTTLE_MS
        ) {
          return false;
        }

        lastActivitySentAt = now;
        const request = sendActivityRequest();
        pendingRequest = request;

        try {
          const succeeded = await request;

          if (!succeeded && force && !expired) {
            setExtendError("Your session could not be extended. Please sign in again.");
          }

          return succeeded;
        } finally {
          if (pendingRequest === request) pendingRequest = null;
          syncDeadline();
        }
      } catch (error) {
        if (force && !expired) {
          setExtendError(error.message || "Unable to extend your session. Please try again.");
        }
        return false;
      } finally {
        if (force) setIsExtending(false);
      }
    }

    activityHandler.current = () => recordActivity(true);

    const trackActivity = () => {
      // The warning requires an explicit click; don't let its pointer/key event
      // race the button's server-confirmed extension request.
      if (warningVisibleRef.current) return;
      void recordActivity(false);
    };

    const handleStorage = (event) => {
      if (event.key !== key) return;

      if (event.newValue === null) {
        expire("Your session was ended in another tab. Please sign in again.");
        return;
      }

      syncDeadline();
    };

    const handleVisibilityChange = () => {
      syncDeadline();
      if (!document.hidden && !warningVisibleRef.current) {
        trackActivity();
      }
    };

    window.addEventListener("pointerdown", trackActivity, { passive: true });
    window.addEventListener("pointermove", trackActivity, { passive: true });
    window.addEventListener("keydown", trackActivity);
    window.addEventListener("touchstart", trackActivity, { passive: true });
    window.addEventListener("touchmove", trackActivity, { passive: true });
    window.addEventListener("wheel", trackActivity, { passive: true });
    window.addEventListener("scroll", trackActivity, { passive: true, capture: true });
    window.addEventListener("focus", trackActivity);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const interval = window.setInterval(syncDeadline, 1000);
    syncDeadline();

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pointerdown", trackActivity);
      window.removeEventListener("pointermove", trackActivity);
      window.removeEventListener("keydown", trackActivity);
      window.removeEventListener("touchstart", trackActivity);
      window.removeEventListener("touchmove", trackActivity);
      window.removeEventListener("wheel", trackActivity);
      window.removeEventListener("scroll", trackActivity, true);
      window.removeEventListener("focus", trackActivity);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      activityHandler.current = null;
    };
  }, [token, sessionId, idleExpiresAt, serverClockOffsetMs, warningThresholdMs, onExpire]);

  const staySignedIn = useCallback(() => {
    const handler = activityHandler.current;

    if (typeof handler !== "function") {
      setExtendError("Session confirmation is not ready. Please try again.");
      return Promise.resolve(false);
    }

    return handler();
  }, []);

  const hasActiveSession = Boolean(token && sessionId);

  return {
    warningVisible: hasActiveSession && warningVisible,
    secondsRemaining: hasActiveSession ? secondsRemaining : 0,
    isExtending: hasActiveSession && isExtending,
    extendError: hasActiveSession ? extendError : "",
    staySignedIn,
  };
}
