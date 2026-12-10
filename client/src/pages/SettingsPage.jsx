const THEME_OPTIONS = [
  {
    value: "light",
    label: "Light",
    description: "Use the bright FacilityFix appearance.",
    icon: "☀",
  },
  {
    value: "dark",
    label: "Dark",
    description: "Use a darker appearance across the workspace.",
    icon: "☾",
  },
  {
    value: "system",
    label: "System",
    description: "Follow the appearance setting on this device.",
    icon: "▣",
  },
];

function SettingsPage({ theme, onThemeChange }) {
  return (
    <div className="settings-page">
      <section className="screen-intro">
        <div>
          <p className="eyebrow">PREFERENCES</p>
          <h2>Settings</h2>
          <p className="section-description">
            Choose how FacilityFix looks on this device.
          </p>
        </div>
      </section>

      <section className="settings-card" aria-labelledby="appearance-heading">
        <div className="settings-card-heading">
          <div className="settings-heading-icon" aria-hidden="true">◐</div>
          <div>
            <h3 id="appearance-heading">Appearance</h3>
            <p>Personalise the look of your FacilityFix workspace.</p>
          </div>
        </div>

        <div className="settings-theme-options" role="group" aria-label="Choose an appearance">
          {THEME_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`settings-theme-option ${theme === option.value ? "selected" : ""}`}
              onClick={() => onThemeChange(option.value)}
              aria-pressed={theme === option.value}
            >
              <span className="settings-theme-icon" aria-hidden="true">
                {option.icon}
              </span>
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
          Your appearance preference is saved in this browser and remembered on your next visit.
        </p>
      </section>
    </div>
  );
}

export default SettingsPage;
