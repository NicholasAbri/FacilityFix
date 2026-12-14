import FacilitySelect from "../components/FacilitySelect";
import { useState } from "react";
import { Link } from "react-router-dom";

import { API_URLS } from "../config/api";
import { playNotificationChime } from "../utils/notificationSound";

const THEME_OPTIONS = [
  { value: "light", label: "Light", description: "Use the bright FacilityFix appearance.", icon: "☀" },
  { value: "dark", label: "Dark", description: "Use a darker appearance across the workspace.", icon: "☾" },
  { value: "system", label: "System", description: "Follow the appearance setting on this device.", icon: "▣" },
];

const ROLE_LABELS = {
  manager: "Facility Manager",
  reporter: "Reporter",
  repairer: "Repairer",
};

const WORKSPACE_PREFERENCES = {
  manager: [
    { value: "manager-overview", label: "Overview" },
    { value: "manager-new-tickets", label: "New Tickets" },
    { value: "manager-all-tickets", label: "All Tickets" },
  ],
  reporter: [
    { value: "reporter-overview", label: "Overview" },
    { value: "reporter-new-ticket", label: "Report an Issue" },
    { value: "reporter-my-tickets", label: "My Tickets" },
  ],
  repairer: [
    { value: "repairer-overview", label: "Overview" },
    { value: "repairer-assigned-jobs", label: "Assigned Jobs" },
    { value: "repairer-work-history", label: "Work History" },
  ],
};

const DEFAULT_INBOX_PREFERENCES = {
  defaultView: "notifications",
  notificationCategories: {
    ticketUpdates: true,
    messages: true,
    profileUpdates: true,
    announcements: true,
    general: true,
  },
  markMessagesReadOnOpen: true,
  markNotificationsReadOnOpen: true,
  soundEnabled: true,
};

const WORKSPACE_SHORTCUTS = {
  manager: [
    { label: "Overview", description: "Review the facility workspace.", to: "/manager/overview" },
    { label: "New Tickets", description: "Review newly submitted maintenance reports.", to: "/manager/new-tickets" },
    { label: "All Tickets", description: "Track and manage maintenance work.", to: "/manager/tickets" },
    { label: "Reports", description: "Review facility maintenance reports and exports.", to: "/reports" },
    { label: "Inbox", description: "Read your FacilityFix notifications.", to: "/inbox" },
  ],
  reporter: [
    { label: "Report an Issue", description: "Submit a maintenance issue.", to: "/report/new" },
    { label: "My Tickets", description: "Follow the progress of your reports.", to: "/report/tickets" },
    { label: "Reports", description: "Review your submitted ticket history.", to: "/reports" },
    { label: "Inbox", description: "Read updates about your requests.", to: "/inbox" },
  ],
  repairer: [
    { label: "Assigned Jobs", description: "Review work assigned to you.", to: "/repairer/jobs" },
    { label: "Work History", description: "Review jobs you have completed.", to: "/repairer/history" },
    { label: "Reports", description: "Review your assigned work history.", to: "/reports" },
    { label: "Inbox", description: "Read your FacilityFix notifications.", to: "/inbox" },
  ],
};

function SettingsPage({
  theme,
  token,
  user,
  onThemeChange,
  onDefaultWorkspaceChange,
  onInboxPreferencesChange,
  onLogout,
}) {
  const [savingTheme, setSavingTheme] = useState(false);
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [savingInbox, setSavingInbox] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const shortcuts = WORKSPACE_SHORTCUTS[user?.role] || [];
  const workspaceOptions = WORKSPACE_PREFERENCES[user?.role] || [];
  const roleName = ROLE_LABELS[user?.role] || "FacilityFix user";
  const selectedWorkspace =
    user?.preferences?.defaultWorkspace || workspaceOptions[0]?.value || "";
  const inboxPreferences = {
    ...DEFAULT_INBOX_PREFERENCES,
    ...(user?.preferences?.inbox || {}),
    notificationCategories: {
      ...DEFAULT_INBOX_PREFERENCES.notificationCategories,
      ...(user?.preferences?.inbox?.notificationCategories || {}),
    },
  };

  async function savePreference(field, value) {
    const response = await fetch(`${API_URLS.base}/profile/preferences`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ [field]: value }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || "Unable to save your preference.");
    }

    return data;
  }

  async function handleThemeChange(nextTheme) {
    if (!token || savingTheme || nextTheme === theme) return;

    setSavingTheme(true);
    setFeedback({ type: "", message: "" });

    try {
      const data = await savePreference("appearance", nextTheme);
      onThemeChange(data.preferences?.appearance || nextTheme);
      setFeedback({
        type: "success",
        message: "Appearance saved to your account. It will follow you on other devices.",
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message: error.message || "Unable to save your appearance preference.",
      });
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleWorkspaceChange(event) {
    const nextWorkspace = event.target.value;
    if (!token || savingWorkspace || nextWorkspace === selectedWorkspace) return;

    setSavingWorkspace(true);
    setFeedback({ type: "", message: "" });

    try {
      const data = await savePreference("defaultWorkspace", nextWorkspace);
      onDefaultWorkspaceChange(
        data.preferences?.defaultWorkspace || nextWorkspace,
      );
      setFeedback({
        type: "success",
        message: "Your start page has been saved. It will be used the next time you enter your workspace.",
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message: error.message || "Unable to save your start page.",
      });
    } finally {
      setSavingWorkspace(false);
    }
  }

  async function saveInboxPreferences(nextPreferences) {
    if (!token || savingInbox) return;

    setSavingInbox(true);
    setFeedback({ type: "", message: "" });

    try {
      const data = await savePreference("inbox", nextPreferences);
      onInboxPreferencesChange?.(data.preferences?.inbox || nextPreferences);
      setFeedback({
        type: "success",
        message: "Your Inbox preferences have been saved.",
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message: error.message || "Unable to save your Inbox preferences.",
      });
    } finally {
      setSavingInbox(false);
    }
  }

  async function handleTestSound() {
    const played = await playNotificationChime();
    setFeedback({
      type: played ? "success" : "error",
      message: played
        ? "Test sound played. Your browser audio is working."
        : "The browser could not start the test sound. Check this site's sound permissions and try again.",
    });
  }

  return (
    <div className="settings-page">
      <section className="screen-intro">
        <div>
          <p className="eyebrow">PREFERENCES</p>
          <h2>Settings</h2>
          <p className="section-description">
            Manage your account preferences, appearance and workspace shortcuts.
          </p>
        </div>
      </section>

      {feedback.message && (
        <p
          className={feedback.type === "success" ? "settings-feedback success" : "settings-feedback error"}
          role={feedback.type === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}

      <div className="settings-grid">
        <section className="settings-card" aria-labelledby="account-settings-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">♙</div>
            <div>
              <h3 id="account-settings-heading">Account</h3>
              <p>Your active FacilityFix account details.</p>
            </div>
          </div>

          <dl className="settings-account-details">
            <div><dt>Name</dt><dd>{user?.name || "Not available"}</dd></div>
            <div><dt>Email</dt><dd>{user?.email || "Not available"}</dd></div>
            <div><dt>Workspace role</dt><dd>{roleName}</dd></div>
            <div>
              <dt>Account status</dt>
              <dd>
                <span className={user?.isActive === false ? "settings-status inactive" : "settings-status"}>
                  {user?.isActive === false ? "Inactive" : "Active"}
                </span>
              </dd>
            </div>
          </dl>

          <Link className="settings-inline-link" to="/profile">
            Manage profile and email <span aria-hidden="true">→</span>
          </Link>
        </section>

        <section className="settings-card" aria-labelledby="security-settings-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">⌑</div>
            <div>
              <h3 id="security-settings-heading">Security</h3>
              <p>Manage access to your FacilityFix account.</p>
            </div>
          </div>

          <div className="settings-security-copy">
            <strong>Signed-in session</strong>
            <p>
              Signing out revokes your existing FacilityFix sessions. You will
              need to sign in again to access your workspace.
            </p>
          </div>

          <button className="settings-signout-button" type="button" onClick={onLogout}>
            Sign out of FacilityFix
          </button>
        </section>

        <section className="settings-card settings-inbox-card" aria-labelledby="inbox-settings-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">✉</div>
            <div>
              <h3 id="inbox-settings-heading">Inbox</h3>
              <p>Choose how Messages and Notifications behave.</p>
            </div>
          </div>

          <label className="settings-select-label" htmlFor="settings-inbox-default-view">
            Default Inbox view
          </label>
          <FacilitySelect
            id="settings-inbox-default-view"
            value={inboxPreferences.defaultView}
            onChange={(event) =>
              saveInboxPreferences({ ...inboxPreferences, defaultView: event.target.value })
            }
            disabled={savingInbox}
          >
            <option value="messages">Messages</option>
            <option value="notifications">Notifications</option>
          </FacilitySelect>

          <div className="settings-inbox-options">
            <label className="settings-inbox-toggle">
              <input
                type="checkbox"
                checked={inboxPreferences.soundEnabled !== false}
                onChange={(event) =>
                  saveInboxPreferences({
                    ...inboxPreferences,
                    soundEnabled: event.target.checked,
                  })
                }
                disabled={savingInbox}
              />
              <span>
                <strong>Play notification sounds</strong>
                <small>Play a short sound for new notifications while FacilityFix is open. Older unread items remain silent.</small>
              </span>
            </label>
            <label className="settings-inbox-toggle">
              <input
                type="checkbox"
                checked={inboxPreferences.markMessagesReadOnOpen}
                onChange={(event) =>
                  saveInboxPreferences({
                    ...inboxPreferences,
                    markMessagesReadOnOpen: event.target.checked,
                  })
                }
                disabled={savingInbox}
              />
              <span>
                <strong>Mark conversations as read when opened</strong>
                <small>Turn this off to mark each conversation as read manually.</small>
              </span>
            </label>
            <label className="settings-inbox-toggle">
              <input
                type="checkbox"
                checked={inboxPreferences.markNotificationsReadOnOpen}
                onChange={(event) =>
                  saveInboxPreferences({
                    ...inboxPreferences,
                    markNotificationsReadOnOpen: event.target.checked,
                  })
                }
                disabled={savingInbox}
              />
              <span>
                <strong>Mark notifications as read when opened</strong>
                <small>Turn this off to use the Mark as read action yourself.</small>
              </span>
            </label>
          </div>

          <button
            className="settings-test-sound-button"
            type="button"
            onClick={handleTestSound}
          >
            <span aria-hidden="true">♫</span>
            Test notification sound
          </button>

          <div className="settings-inbox-categories">
            <strong>Optional notification categories</strong>
            {[
              ["ticketUpdates", "Ticket updates", "Submission, assignment and work-status updates."],
              ["messages", "New messages", "Alerts when someone sends a ticket message."],
              ["profileUpdates", "Profile updates", "Profile photo and account-profile workflow updates."],
              ["announcements", "Manager announcements", "Announcements sent to your role or account."],
              ["general", "General updates", "Other non-critical FacilityFix updates."],
            ].map(([key, label, description]) => (
              <label className="settings-inbox-toggle" key={key}>
                <input
                  type="checkbox"
                  checked={inboxPreferences.notificationCategories[key] !== false}
                  onChange={(event) =>
                    saveInboxPreferences({
                      ...inboxPreferences,
                      notificationCategories: {
                        ...inboxPreferences.notificationCategories,
                        [key]: event.target.checked,
                      },
                    })
                  }
                  disabled={savingInbox}
                />
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
              </label>
            ))}
          </div>

          <p className="settings-note">
            {savingInbox
              ? "Saving Inbox preferences…"
              : "Account-access, security and email-verification notices are always delivered and cannot be disabled."}
          </p>
        </section>

        <section className="settings-card settings-startpage-card" aria-labelledby="start-page-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">⌂</div>
            <div>
              <h3 id="start-page-heading">Default start page</h3>
              <p>Choose which {roleName} screen opens when you enter FacilityFix.</p>
            </div>
          </div>

          <label className="settings-select-label" htmlFor="settings-default-workspace">
            Open FacilityFix to
          </label>
          <FacilitySelect
            id="settings-default-workspace"
            value={selectedWorkspace}
            onChange={handleWorkspaceChange}
            disabled={savingWorkspace}
          >
            {workspaceOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FacilitySelect>
          <p className="settings-note">
            {savingWorkspace
              ? "Saving your start page…"
              : "This preference is saved to your account and follows you across devices."}
          </p>
        </section>

        <section className="settings-card settings-appearance-card" aria-labelledby="appearance-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">◐</div>
            <div>
              <h3 id="appearance-heading">Appearance</h3>
              <p>Choose how FacilityFix looks across your devices.</p>
            </div>
          </div>

          <div className="settings-theme-options" role="group" aria-label="Choose an appearance">
            {THEME_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`settings-theme-option ${theme === option.value ? "selected" : ""}`}
                onClick={() => handleThemeChange(option.value)}
                aria-pressed={theme === option.value}
                disabled={savingTheme}
              >
                <span className="settings-theme-icon" aria-hidden="true">{option.icon}</span>
                <span className="settings-theme-copy">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
                <span className="settings-theme-check" aria-hidden="true">
                  {theme === option.value ? "✓" : ""}
                </span>
              </button>
            ))}
          </div>

          <p className="settings-note">
            {savingTheme
              ? "Saving your appearance…"
              : "Your choice is saved to your FacilityFix account and applies when you sign in on another device."}
          </p>
        </section>

        <section className="settings-card settings-shortcuts-card" aria-labelledby="workspace-shortcuts-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">↗</div>
            <div>
              <h3 id="workspace-shortcuts-heading">Workspace shortcuts</h3>
              <p>Quick access to common {roleName} tasks.</p>
            </div>
          </div>

          <div className="settings-shortcuts-list">
            {shortcuts.map((shortcut) => (
              <Link className="settings-shortcut" key={shortcut.to} to={shortcut.to}>
                <span>
                  <strong>{shortcut.label}</strong>
                  <small>{shortcut.description}</small>
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default SettingsPage;
