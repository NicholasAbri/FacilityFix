import LoadingSpinner from "../components/LoadingSpinner";
import { API_URLS } from "../config/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSessionCache, getSessionCache, invalidateSessionCache, setSessionCache } from "../utils/sessionCache";
import { Link, useLocation, useNavigate } from "react-router-dom";
import MessagesInboxPanel from "../components/MessagesInboxPanel";

const API = API_URLS.base;

const FILTERS = [
  { value: "all", label: "All notifications" },
  { value: "unread", label: "Unread notifications" },
  { value: "system", label: "System alerts" },
  { value: "announcement", label: "Announcements" },
];

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

function InboxPage({ token, user, onUnreadCountChange }) {
  const location = useLocation();
  const navigate = useNavigate();
  const requestedView = new URLSearchParams(location.search).get("view");
  const activeView = ["messages", "notifications"].includes(requestedView)
    ? requestedView
    : user?.preferences?.inbox?.defaultView === "messages"
      ? "messages"
      : "notifications";
  const [filter, setFilter] = useState("all");
  const cacheKey = `inbox:${filter}`;
  const initialCache = getSessionCache(token, cacheKey)?.data;

  const [notifications, setNotifications] = useState(initialCache?.notifications || []);
  const notificationsRef = useRef(initialCache?.notifications || []);
  const loadRequestVersionRef = useRef(0);
  const [unreadCount, setUnreadCount] = useState(Number(initialCache?.unreadCount) || 0);
  const nextCursorRef = useRef(initialCache?.nextCursor || null);
  const [hasMore, setHasMore] = useState(Boolean(initialCache?.hasMore));
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadingMore, setLoadingMore] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function handleViewChange(view) {
    navigate(`/inbox?view=${view}`, { replace: true });
  }

  const loadNotifications = useCallback(
    async (append = false, { force = false, showLoading = true } = {}) => {
      const requestVersion = ++loadRequestVersionRef.current;

      if (append) {
        setLoadingMore(true);
      } else if (showLoading && !getSessionCache(token, cacheKey)) {
        setLoading(true);
      }

      setError("");

      try {
        const loadPage = async () => {
          const params = new URLSearchParams({
            filter,
            limit: "30",
          });

          if (append && nextCursorRef.current) {
            params.set("before", nextCursorRef.current);
          }

          const response = await fetch(
            `${API}/notifications?${params.toString()}`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.message || "Unable to load your Inbox.");
          }

          return {
            notifications: data.notifications || [],
            unreadCount: Number(data.unreadCount) || 0,
            nextCursor: data.nextCursor || null,
            hasMore: Boolean(data.hasMore),
          };
        };

        const page = append
          ? await loadPage()
          : await fetchSessionCache(token, cacheKey, loadPage, { force });

        if (requestVersion !== loadRequestVersionRef.current) return;

        const updatedNotifications = append
          ? [...notificationsRef.current, ...page.notifications]
          : page.notifications;

        notificationsRef.current = updatedNotifications;
        setNotifications(updatedNotifications);
        setUnreadCount(page.unreadCount);
        nextCursorRef.current = page.nextCursor;
        setHasMore(page.hasMore);

        setSessionCache(token, cacheKey, {
          notifications: updatedNotifications,
          unreadCount: page.unreadCount,
          nextCursor: page.nextCursor,
          hasMore: page.hasMore,
        });

        onUnreadCountChange?.(page.unreadCount);
      } catch (err) {
        setError(err.message || "Unable to load your Inbox.");
      } finally {
        if (requestVersion === loadRequestVersionRef.current) {
          if (!append) setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [token, filter, cacheKey, onUnreadCountChange],
  );

  useEffect(() => {
    const cached = getSessionCache(token, cacheKey)?.data;

    if (cached) {
      notificationsRef.current = cached.notifications || [];
      setNotifications(notificationsRef.current);
      setUnreadCount(Number(cached.unreadCount) || 0);
      nextCursorRef.current = cached.nextCursor || null;
      setHasMore(Boolean(cached.hasMore));
      setLoading(false);
    } else {
      notificationsRef.current = [];
      setNotifications([]);
      setLoading(true);
      nextCursorRef.current = null;
      setHasMore(false);
    }

    loadNotifications(false, { showLoading: !cached });

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadNotifications(false, { showLoading: false, force: true });
      }
    };

    const interval = setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [loadNotifications, token, cacheKey]);



  async function markAsRead(notificationId) {
    loadRequestVersionRef.current += 1;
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

      const updatedNotifications = filter === "unread"
        ? notificationsRef.current.filter((item) => item.id !== notificationId)
        : notificationsRef.current.map((item) =>
            item.id === notificationId
              ? { ...item, readAt: data.notification.readAt || new Date().toISOString() }
              : item,
          );

      invalidateSessionCache(token, [
        "inbox:all",
        "inbox:unread",
        "inbox:system",
        "inbox:announcement",
      ]);
      notificationsRef.current = updatedNotifications;
      setNotifications(updatedNotifications);
      setUnreadCount(data.unreadCount || 0);
      setSessionCache(token, cacheKey, {
        notifications: updatedNotifications,
        unreadCount: data.unreadCount || 0,
        nextCursor: nextCursorRef.current,
        hasMore,
      });
      onUnreadCountChange?.(data.unreadCount || 0);
    } catch (err) {
      setError(err.message || "Unable to update this message.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function markAllAsRead() {
    if (!unreadCount) return;

    loadRequestVersionRef.current += 1;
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
      const updatedNotifications = filter === "unread"
        ? []
        : notificationsRef.current.map((item) => (item.readAt ? item : { ...item, readAt: now }));

      invalidateSessionCache(token, [
        "inbox:all",
        "inbox:unread",
        "inbox:system",
        "inbox:announcement",
      ]);
      notificationsRef.current = updatedNotifications;
      setNotifications(updatedNotifications);
      setUnreadCount(0);
      setSessionCache(token, cacheKey, {
        notifications: updatedNotifications,
        unreadCount: 0,
        nextCursor: nextCursorRef.current,
        hasMore,
      });
      onUnreadCountChange?.(0);
      setMessage(data.message || "All messages have been marked as read.");
    } catch (err) {
      setError(err.message || "Unable to update your Inbox.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function openTarget(notification) {
    if (
      !notification.readAt &&
      user?.preferences?.inbox?.markNotificationsReadOnOpen !== false
    ) {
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
            {activeView === "messages"
              ? "Talk with the people working on a ticket. Every chat shows who can read it."
              : "Announcements, important alerts and updates from your facility."}
          </p>
        </div>
        {activeView === "notifications" && (
          <div className="inbox-unread-summary">
            <strong>{unreadCount}</strong>
            <span>unread updates</span>
          </div>
        )}
      </section>

      <div className="inbox-view-tabs" role="tablist" aria-label="Inbox sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeView === "messages"}
          className={activeView === "messages" ? "inbox-view-tab active" : "inbox-view-tab"}
          onClick={() => handleViewChange("messages")}
        >
          Messages
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === "notifications"}
          className={activeView === "notifications" ? "inbox-view-tab active" : "inbox-view-tab"}
          onClick={() => handleViewChange("notifications")}
        >
          Notifications
          {unreadCount > 0 && <span>{unreadCount}</span>}
        </button>
      </div>

      {activeView === "messages" ? (
        <MessagesInboxPanel
          token={token}
          user={user}
          onUnreadCountChange={onUnreadCountChange}
        />
      ) : (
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
        {message && <p className="success-message action-success-toast" role="status">{message}</p>}

        {loading ? (
          <div className="inbox-empty"><LoadingSpinner label="Loading your messages" /></div>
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
              {loadingMore ? <LoadingSpinner label="Loading" size="small" /> : "Load older messages"}
            </button>
          </div>
        )}
      </section>
      )}
    </div>
  );
}

export default InboxPage;
