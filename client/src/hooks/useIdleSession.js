import { useCallback, useEffect, useRef, useState } from "react";
import { API_URLS } from "../config/api";

const WARNING_BEFORE_MS = 2 * 60 * 1000;
const ACTIVITY_THROTTLE_MS = 20 * 1000;
const NEAR_EXPIRY_FORCE_WINDOW_MS = 60 * 1000;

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
  onExpire,
}) {
  const [warningVisible, setWarningVisible] = useState(false);
  const activityHandler = useRef(null);

  useEffect(() => {
    if (!token) {
      setWarningVisible(false);
      activityHandler.current = null;
      return undefined;
    }

    if (!sessionId) {
      onExpire("Your session needs to be refreshed. Please sign in again.");
      return undefined;
    }

    let expired = false;
    let pending = false;
    let lastActivitySentAt = 0;
    const key = expiryStorageKey(sessionId);
    const fallbackExpiry = Date.parse(idleExpiresAt) || 0;
    let currentExpiry = readSharedExpiry(key, fallbackExpiry);

    if (currentExpiry > 0) writeSharedExpiry(key, currentExpiry);

    const expire = (message) => {
      if (expired) return;
      expired = true;
      try {
        localStorage.removeItem(key);
      } catch {
        // Local sign-out still proceeds if storage is unavailable.
      }
      setWarningVisible(false);
      onExpire(message);
    };

    const syncDeadline = () => {
      if (expired) return;
      const sharedExpiry = readSharedExpiry(key, currentExpiry);
      if (sharedExpiry > currentExpiry) currentExpiry = sharedExpiry;

      const remaining = currentExpiry - Date.now();
      if (remaining <= 0) {
        expire("You were signed out after 30 minutes of inactivity. Please sign in again.");
        return;
      }

      setWarningVisible(remaining <= WARNING_BEFORE_MS);
    };

    async function recordActivity(force = false) {
      if (expired || pending || document.hidden) return;

      const now = Date.now();
      const remaining = currentExpiry - now;

      if (remaining <= 0) {
        expire("You were signed out after 30 minutes of inactivity. Please sign in again.");
        return;
      }

      if (
        !force &&
        now - lastActivitySentAt < ACTIVITY_THROTTLE_MS &&
        remaining > NEAR_EXPIRY_FORCE_WINDOW_MS
      ) {
        return;
      }

      pending = true;
      lastActivitySentAt = now;

      try {
        const response = await fetch(`${API_URLS.auth}/session/activity`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (response.status === 401) {
          expire("Your session has ended. Please sign in again.");
          return;
        }

        if (!response.ok) return;

        const data = await response.json().catch(() => ({}));
        const nextExpiry = Date.parse(data.session?.idleExpiresAt || "");

        if (!Number.isFinite(nextExpiry) || nextExpiry <= Date.now()) return;

        currentExpiry = nextExpiry;
        writeSharedExpiry(key, nextExpiry);
        setWarningVisible(false);
      } catch {
        // Keep the last server-confirmed deadline; retry on later user activity.
      } finally {
        pending = false;
        syncDeadline();
      }
    }

    activityHandler.current = recordActivity;

    const trackActivity = () => recordActivity(false);
    const handleStorage = (event) => {
      if (event.key === key) syncDeadline();
    };

    window.addEventListener("pointerdown", trackActivity, { passive: true });
    window.addEventListener("keydown", trackActivity);
    window.addEventListener("touchstart", trackActivity, { passive: true });
    window.addEventListener("touchmove", trackActivity, { passive: true });
    window.addEventListener("wheel", trackActivity, { passive: true });
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", syncDeadline);

    const interval = window.setInterval(syncDeadline, 1000);
    syncDeadline();

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pointerdown", trackActivity);
      window.removeEventListener("keydown", trackActivity);
      window.removeEventListener("touchstart", trackActivity);
      window.removeEventListener("touchmove", trackActivity);
      window.removeEventListener("wheel", trackActivity);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", syncDeadline);
      activityHandler.current = null;
    };
  }, [token, sessionId, idleExpiresAt, onExpire]);

  const staySignedIn = useCallback(() => {
    activityHandler.current?.(true);
  }, []);

  return { warningVisible, staySignedIn };
}
