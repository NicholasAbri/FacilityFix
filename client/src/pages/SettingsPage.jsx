import { useState } from "react";
import { Link } from "react-router-dom";

import { API_URLS } from "../config/api";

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

const WORKSPACE_SHORTCUTS = {
  manager: [
    { label: "Overview", description: "Review the facility workspace.", to: "/manager/overview" },
    { label: "New Tickets", description: "Review newly submitted maintenance reports.", to: "/manager/new-tickets" },
    { label: "All Tickets", description: "Track and manage maintenance work.", to: "/manager/tickets" },
    { label: "Inbox", description: "Read your FacilityFix notifications.", to: "/inbox" },
  ],
  reporter: [
    { label: "Report an Issue", description: "Submit a maintenance issue.", to: "/report/new" },
    { label: "My Tickets", description: "Follow the progress of your reports.", to: "/report/tickets" },
    { label: "Inbox", description: "Read updates about your requests.", to: "/inbox" },
  ],
  repairer: [
    { label: "Assigned Jobs", description: "Review work assigned to you.", to: "/repairer/jobs" },
    { label: "Work History", description: "Review jobs you have completed.", to: "/repairer/history" },
    { label: "Inbox", description: "Read your FacilityFix notifications.", to: "/inbox" },
  ],
};

function SettingsPage({ theme, token, user, onThemeChange, onLogout }) {
  const [savingTheme, setSavingTheme] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const shortcuts = WORKSPACE_SHORTCUTS[user?.role] || [];
  const roleName = ROLE_LABELS[user?.role] || "FacilityFix user";

  async function handleThemeChange(nextTheme) {
    if (!token || savingTheme || nextTheme === theme) return;

    setSavingTheme(true);
    setFeedback({ type: "", message: "" });

    try {
      const response = await fetch(`${API_URLS.base}/profile/preferences`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ appearance: nextTheme }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Unable to save your appearance preference.");
      }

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
              ? "Saving your preference…"
              : "Your choice is saved to your FacilityFix account and applies when you sign in on another device."}
          </p>
        </section>

        <section className="settings-card settings-shortcuts-card" aria-labelledby="workspace-shortcuts-heading">
          <div className="settings-card-heading">
            <div className="settings-heading-icon" aria-hidden="true">⌂</div>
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
