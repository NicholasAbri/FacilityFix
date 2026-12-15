import LoadingSpinner from "../components/LoadingSpinner";
import FacilitySelect from "../components/FacilitySelect";
import { API_URLS } from "../config/api";
import { useCallback, useEffect, useState } from "react";
import { fetchSessionCache, getSessionCache, setSessionCache } from "../utils/sessionCache";

const API = API_URLS.base;

const AUDIENCES = [
  { value: "everyone", label: "Everyone" },
  { value: "reporters", label: "Reporters only" },
  { value: "repairers", label: "Repairers only" },
  { value: "individual", label: "One individual user" },
];

function audienceLabel(announcement) {
  if (announcement.audience === "individual") {
    const person = announcement.targetUser;
    return person
      ? `Only ${person.name} (${person.role})`
      : "Individual user";
  }

  return AUDIENCES.find((item) => item.value === announcement.audience)?.label ||
    announcement.audience;
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

function AnnouncementsPage({ token }) {
  const recipientCache = getSessionCache(token, "announcements:recipients")?.data;
  const historyCache = getSessionCache(token, "announcements:history")?.data;

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("everyone");
  const [targetUserId, setTargetUserId] = useState("");
  const [recipients, setRecipients] = useState(recipientCache || []);
  const [announcements, setAnnouncements] = useState(historyCache || []);
  const [loading, setLoading] = useState(() => !(recipientCache && historyCache));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const loadData = useCallback(
    async ({ force = false, showLoading = true } = {}) => {
      const hasCachedData = Boolean(
        getSessionCache(token, "announcements:recipients") &&
        getSessionCache(token, "announcements:history")
      );

      if (showLoading && !hasCachedData) setLoading(true);
      setError("");

      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [historyData, recipientsData] = await Promise.all([
          fetchSessionCache(token, "announcements:history", async () => {
            const response = await fetch(`${API}/announcements`, { headers });
            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.message || "Unable to load announcements.");
            }
            return Array.isArray(data) ? data : data.announcements || [];
          }, { force }),
          fetchSessionCache(token, "announcements:recipients", async () => {
            const response = await fetch(`${API}/announcements/recipients`, { headers });
            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.message || "Unable to load recipients.");
            }
            return Array.isArray(data) ? data : [];
          }, { force }),
        ]);

        setAnnouncements(historyData);
        setRecipients(recipientsData);
      } catch (err) {
        setError(err.message || "Unable to load announcement data.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadData({ showLoading: true }));

    const refreshIfVisible = () => {
      if (!document.hidden) {
        loadData({ showLoading: false, force: true });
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
  }, [loadData]);

  const eligibleRecipients = recipients;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setToast("");

    if (audience === "individual" && !targetUserId) {
      setError("Choose an individual recipient.");
      return;
    }

    setSending(true);

    try {
      const response = await fetch(`${API}/announcements`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          audience,
          ...(audience === "individual" ? { targetUserId } : {}),
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to send this announcement.");
      }

      const updatedAnnouncements = [data.announcement, ...announcements];
      setAnnouncements(updatedAnnouncements);
      setSessionCache(token, "announcements:history", updatedAnnouncements);
      setTitle("");
      setMessage("");
      setAudience("everyone");
      setTargetUserId("");
      setToast(data.message || "Announcement sent successfully.");
    } catch (err) {
      setError(err.message || "Unable to send this announcement.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="announcements-page">
      <section className="screen-intro">
        <div>
          <p className="eyebrow">COMMUNICATIONS</p>
          <h2>Announcements</h2>
          <p className="section-description">
            Send important messages to everyone, a role group, or one individual user.
          </p>
        </div>
      </section>

      {error && <p className="error-message" role="alert">{error}</p>}
      {toast && <p className="success-message action-success-toast" role="status">{toast}</p>}

      <section className="announcement-composer">
        <div className="announcement-section-heading">
          <div>
            <h3>Compose announcement</h3>
            <p>Recipients will receive this message in their FacilityFix Inbox.</p>
          </div>
        </div>

        <form className="announcement-form" onSubmit={handleSubmit}>
          <label>
            Announcement title
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={140}
              placeholder="e.g. Upcoming facility maintenance"
              required
            />
          </label>

          <label>
            Message
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={2000}
              rows={5}
              placeholder="Write the important details for your recipients..."
              required
            />
            <small>{message.length}/2,000 characters</small>
          </label>

          <label>
            Recipients
            <FacilitySelect
              value={audience}
              onChange={(event) => {
                setAudience(event.target.value);
                setTargetUserId("");
              }}
            >
              {AUDIENCES.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </FacilitySelect>
          </label>

          {audience === "individual" && (
            <label>
              Select individual user
              <FacilitySelect
                value={targetUserId}
                onChange={(event) => setTargetUserId(event.target.value)}
                required
              >
                <option value="">Choose an active user</option>
                {eligibleRecipients.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name} — {person.role} ({person.email})
                  </option>
                ))}
              </FacilitySelect>
              {eligibleRecipients.length === 0 && (
                <small>There are no other active FacilityFix accounts.</small>
              )}
            </label>
          )}

          <div className="announcement-form-footer">
            <small>
              {audience === "everyone"
                ? "This announcement will be sent to all other active FacilityFix users."
                : audience === "reporters"
                  ? "Only active Reporter accounts will receive this announcement."
                  : audience === "repairers"
                    ? "Only active Repairer accounts will receive this announcement."
                    : "Only the selected user will receive this announcement."}
            </small>
            <button type="submit" className="profile-primary-button" disabled={sending || loading}>
              {sending ? "Sending..." : "Send announcement"}
            </button>
          </div>
        </form>
      </section>

      <section className="announcement-history">
        <div className="announcement-section-heading">
          <div>
            <h3>Sent announcements</h3>
            <p>Your recent announcement history.</p>
          </div>
          
        </div>

        {loading ? (
          <div className="empty-state"><LoadingSpinner label="Loading announcement history" /></div>
        ) : announcements.length === 0 ? (
          <div className="inbox-empty">
            <h3>No announcements yet</h3>
            <p>Announcements you send will appear here.</p>
          </div>
        ) : (
          <div className="announcement-list">
            {announcements.map((item) => (
              <article className="announcement-history-card" key={item.id}>
                <div className="announcement-history-topline">
                  <span className="inbox-type-label announcement">MANAGER ANNOUNCEMENT</span>
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                </div>
                <h4>{item.title}</h4>
                <p>{item.message}</p>
                <div className="announcement-history-meta">
                  <span>{audienceLabel(item)}</span>
                  <span>Delivered to {item.recipientCount} {item.recipientCount === 1 ? "user" : "users"}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default AnnouncementsPage;
