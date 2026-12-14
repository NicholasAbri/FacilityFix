function DashboardStatusBreakdown({ title, description, items, total }) {
  return (
    <section className="dashboard dashboard-status-panel">
      <div className="dashboard-heading">
        <div>
          <h3>{title}</h3>
          <p className="section-description">{description}</p>
        </div>
      </div>

      <div className="dashboard-status-list">
        {items.map((item) => {
          const percentage = total > 0
            ? Math.round((item.value / total) * 100)
            : 0;

          return (
            <div className="dashboard-status-item" key={item.label}>
              <div className="dashboard-status-heading">
                <span className="dashboard-status-label">
                  <span className={`dashboard-status-dot dashboard-status-dot--${item.tone}`} />
                  {item.label}
                </span>
                <strong>{item.value}</strong>
              </div>
              <div
                className="dashboard-status-track"
                role="progressbar"
                aria-label={item.label}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={item.value}
              >
                <span
                  className={`dashboard-status-fill dashboard-status-fill--${item.tone}`}
                  style={{ width: `${percentage}%` }}
                />
              </div>
              <small>{percentage}% of tickets</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default DashboardStatusBreakdown;
