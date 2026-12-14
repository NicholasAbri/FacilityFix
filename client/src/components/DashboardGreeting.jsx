import { useEffect, useState } from "react";

function getTimeGreeting() {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

function getFirstName(name) {
  if (typeof name !== "string") return "";
  return name.trim().split(/\s+/)[0] || "";
}

function DashboardGreeting({ name, description }) {
  const [timeGreeting, setTimeGreeting] = useState(getTimeGreeting);
  const firstName = getFirstName(name);

  useEffect(() => {
    function refreshGreeting() {
      setTimeGreeting(getTimeGreeting());
    }

    const interval = window.setInterval(refreshGreeting, 60000);
    window.addEventListener("focus", refreshGreeting);
    document.addEventListener("visibilitychange", refreshGreeting);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshGreeting);
      document.removeEventListener("visibilitychange", refreshGreeting);
    };
  }, []);

  return (
    <div className="dashboard-greeting" aria-live="off">
      <h2>{timeGreeting}, {firstName || "there"}!</h2>
      <p className="section-description">{description}</p>
    </div>
  );
}

export default DashboardGreeting;
