import { API_URLS } from "../config/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const API = API_URLS.base;

const FILTERS = [
  { value: "all", label: "All messages" },
  { value: "unread", label: "Unread" },
  { value: "system", label: "System" },
  { value: "announcement", label: "Announcements" },
];

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

function InboxPage({ token, onUnreadCountChange }) {
  const [filter, setFilter] = useState("all");
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const nextCursorRef = useRef(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadNotifications = useCallback(
    async (append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      setError("");

      try {
        const params = new URLSearchParams({
          filter,
          limit: "30",
        });

        if (append && nextCursorRef.current) {
          params.set("before", nextCursorRef.current);
        }

        const response = await fetch(
          `${API}/notifications?${params.toString()}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to load your Inbox.");
        }

        setNotifications((current) =>
          append
            ? [...current, ...(data.notifications || [])]
            : data.notifications || [],
        );
        setUnreadCount(data.unreadCount || 0);
        nextCursorRef.current = data.nextCursor || null;
        setHasMore(Boolean(data.hasMore));
        onUnreadCountChange?.(data.unreadCount || 0);
      } catch (err) {
        setError(err.message || "Unable to load your Inbox.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, filter, onUnreadCountChange],
  );

  useEffect(() => {
    nextCursorRef.current = null;
    setHasMore(false);
    loadNotifications(false);
  }, [loadNotifications]);

  async function markAsRead(notificationId) {
    setUpdatingId(notificationId);
    setError("");

    try {
      const response = await fetch(
        `${API}/notifications/${notificationId}/read`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to update this message.");
      }

      setNotifications((current) =>
        filter === "unread"
          ? current.filter((item) => item.id !== notificationId)
          : current.map((item) =>
              item.id === notificationId
                ? { ...item, readAt: data.notification.readAt || new Date().toISOString() }
                : item,
            ),
      );
      setUnreadCount(data.unreadCount || 0);
      onUnreadCountChange?.(data.unreadCount || 0);
    } catch (err) {
      setError(err.message || "Unable to update this message.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function markAllAsRead() {
    if (!unreadCount) return;

    setUpdatingId("all");
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/notifications/read-all`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to mark messages as read.");
      }

      const now = new Date().toISOString();
      setNotifications((current) =>
        filter === "unread"
          ? []
          : current.map((item) => (item.readAt ? item : { ...item, readAt: now })),
      );
      setUnreadCount(0);
      onUnreadCountChange?.(0);
      setMessage(data.message || "All messages have been marked as read.");
    } catch (err) {
      setError(err.message || "Unable to update your Inbox.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function openTarget(notification) {
    if (!notification.readAt) {
      await markAsRead(notification.id);
    }
  }

  return (
    <div className="inbox-page">
      <section className="screen-intro inbox-intro">
        <div>
          <p className="eyebrow">COMMUNICATIONS</p>
          <h2>Inbox</h2>
          <p className="section-description">
            Important updates and announcements about your FacilityFix account and work.
          </p>
        </div>
        <div className="inbox-unread-summary">
          <strong>{unreadCount}</strong>
          <span>unread</span>
        </div>
      </section>

      <section className="inbox-panel">
        <div className="inbox-toolbar">
          <div className="inbox-filters" role="group" aria-label="Filter Inbox messages">
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={filter === item.value ? "inbox-filter active" : "inbox-filter"}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
                {item.value === "unread" && unreadCount > 0 && (
                  <span className="inbox-filter-count">{unreadCount}</span>
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="inbox-mark-all"
            onClick={markAllAsRead}
            disabled={!unreadCount || updatingId === "all"}
          >
            {updatingId === "all" ? "Updating..." : "Mark all as read"}
          </button>
        </div>

        {error && <p className="error-message" role="alert">{error}</p>}
        {message && <p className="success-message" role="status">{message}</p>}

        {loading ? (
          <p className="inbox-empty">Loading your messages...</p>
        ) : notifications.length === 0 ? (
          <div className="inbox-empty">
            <span className="inbox-empty-icon" aria-hidden="true">✉</span>
            <h3>You're all caught up</h3>
            <p>Important updates and announcements will appear here.</p>
          </div>
        ) : (
          <div className="inbox-list">
            {notifications.map((notification) => (
              <article
                key={notification.id}
                className={`inbox-message ${notification.readAt ? "is-read" : "is-unread"}`}
              >
                <div className="inbox-message-indicator" aria-hidden="true">
                  {!notification.readAt && <span />}
                </div>

                <div className="inbox-message-content">
                  <div className="inbox-message-topline">
                    <span className={`inbox-type-label ${notification.sourceType}`}>
                      {notification.sourceType === "announcement"
                        ? "MANAGER ANNOUNCEMENT"
                        : "SYSTEM NOTIFICATION"}
                    </span>
                    <time dateTime={notification.createdAt}>
                      {formatDate(notification.createdAt)}
                    </time>
                  </div>

                  <h3>{notification.title}</h3>
                  <p>{notification.message}</p>

                  <div className="inbox-message-actions">
                    {notification.targetPath ? (
                      <Link
                        className="inbox-open-link"
                        to={notification.targetPath}
                        onClick={() => openTarget(notification)}
                      >
                        Open related page
                      </Link>
                    ) : null}

                    {!notification.readAt && (
                      <button
                        type="button"
                        className="inbox-mark-read"
                        onClick={() => markAsRead(notification.id)}
                        disabled={updatingId === notification.id}
                      >
                        {updatingId === notification.id ? "Updating..." : "Mark as read"}
                      </button>
                    )}
                    {notification.readAt && (
                      <span className="inbox-read-label">Read</span>
                    )}
                    {notification.sourceType === "announcement" && notification.senderName && (
                      <span className="inbox-sender">From {notification.senderName}</span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {!loading && hasMore && (
          <div className="inbox-load-more">
            <button
              type="button"
              className="refresh-button"
              onClick={() => loadNotifications(true)}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading..." : "Load older messages"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default InboxPage;
