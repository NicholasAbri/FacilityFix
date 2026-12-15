import { API_URLS } from "./config/api";
import {
  unlockNotificationAudio,
  playNotificationChime as playInboxNotificationChime,
} from "./utils/notificationSound";
import { clearSessionCache, fetchSessionCache } from "./utils/sessionCache";
import useIdleSession from "./hooks/useIdleSession";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bell } from "lucide-react";
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import RequestStatusPage from "./pages/RequestStatusPage";
import ReporterPage from "./pages/ReporterPage";
import TicketsPage from "./pages/TicketsPage";
import ReporterTicketProgressPage from "./pages/ReporterTicketProgressPage";
import FacilityBoardPage from "./pages/FacilityBoardPage";
import ManagerPage from "./pages/ManagerPage";
import RepairerPage from "./pages/RepairerPage";
import OverviewPage from "./pages/OverviewPage";
import RepairerHistoryPage from "./pages/RepairerHistoryPage";
import ProfilePage from "./pages/ProfilePage";
import ProfilePhotoRequestsPage from "./pages/ProfilePhotoRequestsPage";
import EmailChangeRequestsPage from "./pages/EmailChangeRequestsPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import InboxPage from "./pages/InboxPage";
import MessagesInboxPanel from "./components/MessagesInboxPanel";
import ConfirmationModal from "./components/ConfirmationModal";
import AnnouncementsPage from "./pages/AnnouncementsPage";
import SettingsPage from "./pages/SettingsPage";
import FacilitySetupPage from "./pages/FacilitySetupPage";
import FacilityInformationPage from "./pages/FacilityInformationPage";
import ReportsPage from "./pages/ReportsPage";

import "./App.css";

const TICKETS_API = API_URLS.tickets;

// Set to true if you want the menu kept open the first time someone visits.
const DEFAULT_PINNED = false;
const SIDEBAR_KEY = "facilityfix_sidebar_pinned";
const THEME_KEY = "facilityfix_theme";
const DEFAULT_SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const DEFAULT_SESSION_WARNING_BEFORE_MS = 2 * 60 * 1000;

function readStoredDuration(key, fallback) {
  const stored = Number(sessionStorage.getItem(key));
  return Number.isFinite(stored) && stored > 0 ? stored : fallback;
}

function getSavedTheme() {
  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    return ["light", "dark", "system"].includes(savedTheme) ? savedTheme : "system";
  } catch {
    return "system";
  }
}

function homeFor(userOrRole) {
  const role =
    typeof userOrRole === "string" ? userOrRole : userOrRole?.role;
  const preferredWorkspace =
    typeof userOrRole === "object"
      ? userOrRole?.preferences?.defaultWorkspace
      : "";

  const destinations = {
    manager: {
      "manager-overview": "/manager/overview",
      "manager-new-tickets": "/manager/new-tickets",
      "manager-all-tickets": "/manager/tickets",
    },
    reporter: {
      "reporter-overview": "/report/overview",
      "reporter-new-ticket": "/report/new",
      "reporter-my-tickets": "/report/tickets",
    },
    repairer: {
      "repairer-overview": "/repairer/overview",
      "repairer-assigned-jobs": "/repairer/jobs",
      "repairer-work-history": "/repairer/history",
    },
  };

  const defaultWorkspace = {
    manager: "manager-overview",
    reporter: "reporter-overview",
    repairer: "repairer-overview",
  }[role];

  return destinations[role]?.[preferredWorkspace] ||
    destinations[role]?.[defaultWorkspace] ||
    "/login";
}

function roleLabel(role) {
  const labels = {
    manager: "Facility Manager",
    reporter: "Reporter",
    repairer: "Repairer",
  };

  return labels[role] || "User";
}

function accountSubtitle(user) {
  return user.username ? `@${user.username}` : roleLabel(user.role);
}

function pageTitle(pathname) {
  if (pathname.startsWith("/report/tickets/")) return "Track Ticket";
  const titles = {
    "/facility-setup": "Facility Setup",
    "/facility": "Facility Information",
    "/manager/overview": "Overview",
    "/manager/new-tickets": "New Tickets",
    "/manager/tickets": "All Tickets",
    "/manager/reporters": "Reporter Management",
    "/manager/repairers": "Repairer Management",
    "/manager/profile-photo-requests": "Profile Photo Requests",
    "/manager/email-change-requests": "Repairer Email Requests",
    "/manager/announcements": "Announcements",
    "/inbox": "Inbox",
    "/reports": "Reports",
    "/profile": "My Profile",
    "/settings": "Settings",
    "/verify-email": "Verify Email",
    "/report/overview": "Overview",
    "/report/new": "Report an Issue",
    "/report/tickets": "My Tickets",
    "/report/board": "Facility Maintenance Board",
    "/repairer/overview": "Overview",
    "/repairer/jobs": "Assigned Jobs",
    "/repairer/history": "Work History",
  };

  return titles[pathname] || "Workspace";
}

function getNavigation(role, ticketCount, unreadCount) {
  if (role === "manager") {
    return [
      { label: "Overview", to: "/manager/overview", icon: "⌂" },
      { label: "New Tickets", to: "/manager/new-tickets", icon: "✦" },
      { label: "All Tickets", to: "/manager/tickets", icon: "▤" },
      { label: "Reporters", to: "/manager/reporters", icon: "♙" },
      { label: "Repairers", to: "/manager/repairers", icon: "⚒" },
      { label: "Reports", to: "/reports", icon: "▥" },
      { label: "Photo Requests", to: "/manager/profile-photo-requests", icon: "▧" },
      { label: "Email Requests", to: "/manager/email-change-requests", icon: "✉" },
      {
        label: "Inbox",
        to: "/inbox",
        icon: "▣",
        count: unreadCount > 0 ? unreadCount : null,
      },
      { label: "Announcements", to: "/manager/announcements", icon: "◉" },
      { label: "Facility Information", to: "/facility", icon: "⌂" },
      { label: "My Profile", to: "/profile", icon: "♙" },
      { label: "Settings", to: "/settings", icon: "⚙" },
    ];
  }

  if (role === "reporter") {
    return [
      { label: "Overview", to: "/report/overview", icon: "⌂" },
      { label: "Report an Issue", to: "/report/new", icon: "+" },
      {
        label: "My Tickets",
        to: "/report/tickets",
        icon: "▤",
        count: ticketCount,
      },
      { label: "Facility Board", to: "/report/board", icon: "▦" },
      { label: "Reports", to: "/reports", icon: "▥" },
      {
        label: "Inbox",
        to: "/inbox",
        icon: "▣",
        count: unreadCount > 0 ? unreadCount : null,
      },
      { label: "Facility Information", to: "/facility", icon: "⌂" },
      { label: "My Profile", to: "/profile", icon: "♙" },
      { label: "Settings", to: "/settings", icon: "⚙" },
    ];
  }

  if (role === "repairer") {
    return [
      { label: "Overview", to: "/repairer/overview", icon: "⌂" },
      { label: "Assigned Jobs", to: "/repairer/jobs", icon: "⚒" },
      { label: "Work History", to: "/repairer/history", icon: "◷" },
      { label: "Reports", to: "/reports", icon: "▥" },
      {
        label: "Inbox",
        to: "/inbox",
        icon: "▣",
        count: unreadCount > 0 ? unreadCount : null,
      },
      { label: "Facility Information", to: "/facility", icon: "⌂" },
      { label: "My Profile", to: "/profile", icon: "♙" },
      { label: "Settings", to: "/settings", icon: "⚙" },
    ];
  }

  return [];
}

function RequireAuth({ user, allowedRoles, children }) {
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={homeFor(user)} replace />;
  }

  return children;
}

function ManagerFacilityGate({ user, token, setupState, onRetry, children }) {
  const location = useLocation();

  if (
    user?.role !== "manager" ||
    location.pathname === "/facility-setup" ||
    location.pathname === "/verify-email"
  ) {
    return children;
  }

  if (!token || setupState?.token !== token) {
    return (
      <div className="facility-gate-state">
        <p className="eyebrow">FACILITYFIX</p>
        <h2>Checking facility setup</h2>
        <p className="section-description">Confirming whether the building setup has been completed.</p>
      </div>
    );
  }

  if (setupState.error) {
    return (
      <div className="facility-gate-state">
        <p className="eyebrow">FACILITYFIX</p>
        <h2>Unable to check facility setup</h2>
        <p className="error-message" role="alert">{setupState.error}</p>
        <button type="button" onClick={onRetry}>Try again</button>
      </div>
    );
  }

  if (!setupState.status?.exists || setupState.status.setupStatus !== "complete") {
    return <Navigate to="/facility-setup" replace />;
  }

  return children;
}

function isMobileScreen() {
  return window.matchMedia("(max-width: 700px)").matches;
}

function SidebarIcon() {
  return (
    <svg
      className="sidebar-toggle-icon"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="3.5" />
      <path d="M9.5 4v16" />
      <rect
        className="sidebar-toggle-pane"
        x="4.6"
        y="5.6"
        width="3.4"
        height="12.8"
        rx="1.4"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

function getMobilePrimaryNavigation(role) {
  const more = { label: "More", key: "more", icon: "⋯" };

  const primary = {
    manager: [
      { label: "Overview", to: "/manager/overview", icon: "⌂" },
      { label: "New", to: "/manager/new-tickets", icon: "+", ariaLabel: "New Tickets" },
      { label: "Tickets", to: "/manager/tickets", icon: "▤", ariaLabel: "All Tickets" },
      { label: "Inbox", to: "/inbox", icon: "✉", countType: "unread" },
    ],
    reporter: [
      { label: "Overview", to: "/report/overview", icon: "⌂" },
      { label: "Report", to: "/report/new", icon: "+", ariaLabel: "Report an Issue" },
      { label: "My Tickets", to: "/report/tickets", icon: "▤", countType: "tickets" },
      { label: "Inbox", to: "/inbox", icon: "✉", countType: "unread" },
    ],
    repairer: [
      { label: "Overview", to: "/repairer/overview", icon: "⌂" },
      { label: "Jobs", to: "/repairer/jobs", icon: "⚒", ariaLabel: "Assigned Jobs" },
      { label: "History", to: "/repairer/history", icon: "◷", ariaLabel: "Work History" },
      { label: "Inbox", to: "/inbox", icon: "✉", countType: "unread" },
    ],
  }[role] || [];

  return [...primary, more];
}

function DashboardShell({ token, user, ticketCount, onUnreadCountChange, onLogout, welcomeMessage, children }) {
  const location = useLocation();
  const title = pageTitle(location.pathname);

  // pinned = the person clicked to keep the menu open.
  const [pinned, setPinned] = useState(() => {
    if (isMobileScreen()) return false;

    try {
      const saved = localStorage.getItem(SIDEBAR_KEY);
      return saved === null ? DEFAULT_PINNED : saved === "true";
    } catch {
      return DEFAULT_PINNED;
    }
  });

  // Mobile uses an explicit drawer state; unread reminders must never lock it open.
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const notificationPanelId = useId();
  const locationKey = `${location.pathname}${location.search}`;
  const [notificationBellLocation, setNotificationBellLocation] = useState("");
  const notificationBellOpen = notificationBellLocation === locationKey;
  const [unreadAlertCount, setUnreadAlertCount] = useState(0);
  const [unreadMessageCounts, setUnreadMessageCounts] = useState({
    public: 0,
    private: 0,
    internal: 0,
  });

  // hovering = the mouse is over the button or the sidebar (peek mode).
  const [hovering, setHovering] = useState(false);
  const [sidebarUnreadCount, setSidebarUnreadCount] = useState(0);
  const [incomingMessageToast, setIncomingMessageToast] = useState(null);
  const [floatingConversation, setFloatingConversation] = useState(null);
  const closeFloatingConversation = useCallback(() => setFloatingConversation(null), []);

  useEffect(() => {
    if (!incomingMessageToast) return undefined;
    const timeout = setTimeout(() => setIncomingMessageToast(null), 7000);
    return () => clearTimeout(timeout);
  }, [incomingMessageToast]);

  useEffect(() => {
    if (!notificationBellOpen) return undefined;

    function closeOnOutsidePointer(event) {
      if (!notificationBellRef.current?.contains(event.target)) {
        setNotificationBellLocation("");
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") setNotificationBellLocation("");
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [notificationBellOpen]);

  const navigation = getNavigation(user.role, ticketCount, sidebarUnreadCount);
  const mobileNavigation = getMobilePrimaryNavigation(user.role);
  const mobilePrimaryPaths = new Set(
    mobileNavigation.filter((item) => item.to).map((item) => item.to),
  );
  const moreNavigation = navigation.filter((item) => !mobilePrimaryPaths.has(item.to));
  const mobileMoreActive = moreNavigation.some((item) => item.to === location.pathname);
  const closeTimer = useRef(null);
  const hoverLocked = useRef(false);
  const notificationBellRef = useRef(null);

  // Unread activity is represented by the sidebar badge only.
  // Do not interrupt users with a repeated login callout or pulsing menu.

  const soundEnabled = user?.preferences?.inbox?.soundEnabled !== false;
  const seenNotificationIdsRef = useRef(null);

  const mobileViewport = isMobileScreen();
  const isOpen = mobileViewport ? mobileOpen : pinned || hovering;
  // Unlock Web Audio after a real interaction, then use the shared chime
  // implementation for notifications and the Settings sound test.
  useEffect(() => {
    function unlockAudio() {
      void unlockNotificationAudio();
    }

    document.addEventListener("pointerdown", unlockAudio, true);
    document.addEventListener("keydown", unlockAudio, true);

    return () => {
      document.removeEventListener("pointerdown", unlockAudio, true);
      document.removeEventListener("keydown", unlockAudio, true);
    };
  }, []);

  const playNotificationChime = useCallback(() => {
    if (soundEnabled) void playInboxNotificationChime();
  }, [soundEnabled]);

  // Establish a silent baseline on login, then detect only notifications that
  // arrive during this signed-in session. Polling also refreshes the Inbox badge.
  useEffect(() => {
    if (!token) return undefined;

    let active = true;
    let polling = false;

    async function checkForNewNotifications() {
      if (!active || polling || document.hidden) return;
      polling = true;

      try {
        const response = await fetch(
          `${API_URLS.base}/notifications?filter=all&limit=30`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!response.ok) return;

        const data = await response.json();
        if (!active) return;

        const notifications = Array.isArray(data.notifications)
          ? data.notifications
          : [];
        const knownIds = seenNotificationIdsRef.current;

        if (!knownIds) {
          seenNotificationIdsRef.current = new Set(
            notifications.map((item) => item.id),
          );
        } else {
          const newItems = notifications.filter((item) => !knownIds.has(item.id));
          newItems.forEach((item) => knownIds.add(item.id));

          const params = new URLSearchParams(location.search);
          const viewingTicketId = location.pathname === "/inbox" &&
            params.get("view") === "messages"
            ? params.get("ticketId")
            : null;
          const viewingConversationType = params.get("type") || "public";
          const viewingConversationId = params.get("conversationId") || "";

          const incomingMessages = newItems.filter((item) =>
            item.category === "message" && !item.readAt && item.relatedTicket
          );

          if (incomingMessages.length) {
            const latestMessage = incomingMessages[0];
            setIncomingMessageToast(latestMessage);
          }

          const hasAudibleNewEvent = newItems.some((item) => {
            if (item.readAt) return false;

            const isOpenConversation =
              item.category === "message" &&
              viewingTicketId &&
              item.relatedTicket === viewingTicketId &&
              (item.relatedConversationType || "public") === viewingConversationType &&
              (viewingConversationType !== "private" ||
                item.relatedConversationId === viewingConversationId);

            return !isOpenConversation;
          });

          if (hasAudibleNewEvent) playNotificationChime();
        }

        onUnreadCountChange?.(Number(data.unreadCount) || 0);

        let unreadMessageCount = 0;
        try {
          const messagesResponse = await fetch(
            `${API_URLS.base}/messages/unread-count`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          if (messagesResponse.ok) {
            const messagesData = await messagesResponse.json();
            unreadMessageCount = Number(messagesData.unreadCount) || 0;
            setUnreadMessageCounts({
              public: Number(messagesData.unreadByType?.public) || 0,
              private: Number(messagesData.unreadByType?.private) || 0,
              internal: Number(messagesData.unreadByType?.internal) || 0,
            });
          }
        } catch {
          // Keep the last known conversation count if the Messages API is temporarily unavailable.
        }

        const nonMessageUnreadCount = Number(data.unreadNonMessageCount);
        const notificationCount = Number.isFinite(nonMessageUnreadCount)
          ? nonMessageUnreadCount
          : Number(data.unreadCount) || 0;
        setUnreadAlertCount(notificationCount);
        setSidebarUnreadCount(notificationCount + unreadMessageCount);
      } catch {
        // Keep the last known unread count and continue polling after network recovery.
      } finally {
        polling = false;
      }
    }

    void Promise.resolve().then(checkForNewNotifications);

    const interval = setInterval(() => {
      if (!document.hidden) checkForNewNotifications();
    }, 10000);

    const refreshWhenVisible = () => {
      if (!document.hidden) checkForNewNotifications();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [
    token,
    location.pathname,
    location.search,
    onUnreadCountChange,
    playNotificationChime,
  ]);

  function savePinned(value) {
    if (isMobileScreen()) return;

    try {
      localStorage.setItem(SIDEBAR_KEY, String(value));
    } catch {
      // Storage unavailable; the menu still works for this visit.
    }
  }

  function clearCloseTimer() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  function handlePointerEnter(event) {
    if (event.pointerType !== "mouse" || hoverLocked.current) return;

    clearCloseTimer();
    setHovering(true);
  }

  function handlePointerLeave(event) {
    if (event.pointerType !== "mouse") return;

    hoverLocked.current = false;
    clearCloseTimer();
    closeTimer.current = setTimeout(() => setHovering(false), 200);
  }

  function togglePinned() {
    clearCloseTimer();

    if (isMobileScreen()) {
      setMobileOpen((current) => !current);
      return;
    }

    if (pinned) {
      setPinned(false);
      setHovering(false);
      // Stay closed until the mouse leaves the button and comes back.
      hoverLocked.current = true;
      savePinned(false);
    } else {
      setPinned(true);
      savePinned(true);
    }
  }

  function handleNavigate() {
    if (isMobileScreen()) setMobileOpen(false);
    setMobileMoreOpen(false);
  }

  function scrollMobileWorkspaceToTop() {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }

  function handleMobileNavigation(event, targetPath) {
    handleNavigate();

    // NavLink does not navigate again when its current page is tapped.
    // In that case, keep the route and return the user to the top instead.
    if (location.pathname === targetPath) {
      event.preventDefault();
    }

    window.requestAnimationFrame(scrollMobileWorkspaceToTop);
  }

  function closeSidebar() {
    clearCloseTimer();
    setMobileOpen(false);
    setMobileMoreOpen(false);
    setPinned(false);
    setHovering(false);
  }

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      setMobileMoreOpen(false);
      if (isMobileScreen()) setMobileOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      clearCloseTimer();
    };
  }, []);

  if (location.pathname === "/facility-setup") {
    return (
      <div className="facility-setup-shell">
        <header className="facility-setup-topbar">
          <div className="facility-setup-brand">
            <div className="brand-mark"><img src="/favicon.svg" alt="" aria-hidden="true" /></div>
            <div>
              <strong>FacilityFix</strong>
              <span>Building Maintenance</span>
            </div>
          </div>
          <div className="facility-setup-user">
            <span>{user.name || "Facility Manager"}</span>
            <button type="button" onClick={onLogout}>Sign out</button>
          </div>
        </header>
        <main className="facility-setup-main">{children}</main>
        <footer className="facility-setup-footer">FacilityFix · Building Maintenance</footer>
      </div>
    );
  }

  return (
    <div
      className={`dashboard-layout collapsible ${pinned ? "is-pinned" : ""} ${
        isOpen ? "is-open" : ""
      }`}
    >
      <button
        type="button"
        className="sidebar-toggle"
        onClick={togglePinned}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        aria-label={isOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={isOpen}
        aria-pressed={isMobileScreen() ? mobileOpen : pinned}
      >
        <SidebarIcon />
      </button>

      <div
        className="sidebar-backdrop"
        onClick={closeSidebar}
        aria-hidden="true"
      />

      <aside
        className="sidebar"
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
      >
        <div className="sidebar-brand">
          <div className="brand-mark"><img src="/favicon.svg" alt="" aria-hidden="true" /></div>
          <div>
            <h1>FacilityFix</h1>
            <p>Building Maintenance</p>
          </div>
        </div>

        <div className="sidebar-user">
          <div className="sidebar-avatar">
            {user.profilePhotoUrl ? (
              <img src={user.profilePhotoUrl} alt="" />
            ) : (
              (user.name || "U").charAt(0).toUpperCase()
            )}
          </div>
          <div className="sidebar-user-info">
            <strong>{user.name || "User"}</strong>
            <span>{accountSubtitle(user)}</span>
          </div>
        </div>

        <nav className="sidebar-navigation" aria-label="Workspace navigation">
          <p className="sidebar-section-label">WORKSPACE</p>

          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={handleNavigate}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              <span className="sidebar-link-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
              {item.count !== undefined && item.count !== null && (
                <span className="sidebar-count">{item.count}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-role-note">
            <span className="sidebar-role-dot" />
            <span>{roleLabel(user.role)} workspace</span>
          </div>

          <button className="sidebar-logout" onClick={onLogout} type="button">
            <span aria-hidden="true">↪</span>
            Sign out
          </button>
        </div>
      </aside>

      {incomingMessageToast && (
        <aside className="message-notification-toast" role="status" aria-live="polite">
          <div className="message-notification-icon" aria-hidden="true">✉</div>
          <div className="message-notification-copy">
            <strong>{incomingMessageToast.senderName || "New message"}</strong>
            <p>{incomingMessageToast.message}</p>
            <button
              type="button"
              onClick={() => {
                setFloatingConversation({
                  ticketId: incomingMessageToast.relatedTicket,
                  type: incomingMessageToast.relatedConversationType || "public",
                  conversationId: incomingMessageToast.relatedConversationId || "",
                });
                setIncomingMessageToast(null);
              }}
            >View message</button>
          </div>
          <button
            type="button"
            className="message-notification-dismiss"
            aria-label="Dismiss notification"
            onClick={() => setIncomingMessageToast(null)}
          >×</button>
        </aside>
      )}

      {floatingConversation && (
        <div className="global-chat-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setFloatingConversation(null);
        }}>
          <section className="global-chat-window" role="dialog" aria-modal="true" aria-label="Messages">
            <header className="global-chat-window-header">
              <div><strong>FacilityFix Messages</strong><span>Conversation</span></div>
              <button type="button" aria-label="Close chat" onClick={() => setFloatingConversation(null)}>×</button>
            </header>
            <MessagesInboxPanel
              key={`${floatingConversation.ticketId}:${floatingConversation.type}:${floatingConversation.conversationId || ""}`}
              token={token}
              user={user}
              initialConversation={floatingConversation}
              floating
              onClose={closeFloatingConversation}
              onUnreadCountChange={onUnreadCountChange}
            />
          </section>
        </div>
      )}

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="workspace-topbar-heading">
            <div className="mobile-workspace-brand-mark">
              <img src="/favicon.svg" alt="FacilityFix" />
            </div>
            <div className="workspace-page-title">
              <p className="topbar-eyebrow">FACILITYFIX WORKSPACE</p>
              <h2>{title}</h2>
            </div>
          </div>

          <div className="topbar-notification-wrap" ref={notificationBellRef}>
            <button
              type="button"
              className="topbar-notification-button"
              onClick={() => setNotificationBellLocation((current) => (
                current === locationKey ? "" : locationKey
              ))}
              aria-label={`Notification centre, ${sidebarUnreadCount} unread`}
              aria-haspopup="dialog"
              aria-expanded={notificationBellOpen}
              aria-controls={notificationPanelId}
            >
              <Bell size={19} strokeWidth={1.9} aria-hidden="true" />
              {sidebarUnreadCount > 0 && (
                <span className="topbar-notification-count">
                  {sidebarUnreadCount > 99 ? "99+" : sidebarUnreadCount}
                </span>
              )}
            </button>

            {notificationBellOpen && (
              <section
                id={notificationPanelId}
                className="topbar-notification-panel"
                role="dialog"
                aria-label="Notification centre"
              >
                <header className="topbar-notification-panel-header">
                  <div>
                    <strong>Notification centre</strong>
                    <span>{sidebarUnreadCount} unread item{sidebarUnreadCount === 1 ? "" : "s"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotificationBellLocation("")}
                    aria-label="Close notification centre"
                  >
                    ×
                  </button>
                </header>

                <div className="topbar-notification-section">
                  <p>CONVERSATION CHANNELS</p>
                  <div className="topbar-notification-row">
                    <span>Shared ticket conversations</span>
                    <strong>{unreadMessageCounts.public}</strong>
                  </div>
                  {user.role !== "repairer" && (
                    <div className="topbar-notification-row">
                      <span>Private Reporter–Manager</span>
                      <strong>{unreadMessageCounts.private}</strong>
                    </div>
                  )}
                  {user.role !== "reporter" && (
                    <div className="topbar-notification-row">
                      <span>Internal Manager–Repairer</span>
                      <strong>{unreadMessageCounts.internal}</strong>
                    </div>
                  )}
                </div>

                <div className="topbar-notification-section">
                  <p>OTHER UPDATES</p>
                  <div className="topbar-notification-row">
                    <span>Notifications and announcements</span>
                    <strong>{unreadAlertCount}</strong>
                  </div>
                </div>

                <footer className="topbar-notification-links">
                  <Link to="/inbox?view=messages" onClick={() => setNotificationBellLocation("")}>
                    Open Messages
                  </Link>
                  <Link to="/inbox?view=notifications" onClick={() => setNotificationBellLocation("")}>
                    Open Notifications
                  </Link>
                </footer>
              </section>
            )}
          </div>

          <div className="topbar-user">
            <div className="topbar-user-avatar">
              {user.profilePhotoUrl ? (
                <img src={user.profilePhotoUrl} alt="" />
              ) : (
                (user.name || "U").charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <strong>{user.name || "User"}</strong>
              <span>{accountSubtitle(user)}</span>
            </div>
          </div>
        </header>

        {welcomeMessage && (
          <div className="login-welcome-notice" role="status" aria-live="polite">
            <span className="login-welcome-mark" aria-hidden="true">✦</span>
            <span>{welcomeMessage}</span>
          </div>
        )}

        <main className="workspace-content" key={location.pathname}>{children}</main>

        <footer className="workspace-footer">
          FacilityFix <span>·</span> Building Maintenance
        </footer>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Primary mobile navigation">
        {mobileNavigation.map((item) => {
          if (item.key === "more") {
            return (
              <button
                key="more"
                type="button"
                className={`mobile-nav-item ${mobileMoreActive || mobileMoreOpen ? "active" : ""}`}
                onClick={() => setMobileMoreOpen((current) => !current)}
                aria-expanded={mobileMoreOpen}
                aria-haspopup="dialog"
              >
                <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
                <span className="mobile-nav-label">{item.label}</span>
              </button>
            );
          }

          const itemCount = item.countType === "unread"
            ? sidebarUnreadCount
            : item.countType === "tickets"
              ? ticketCount
              : null;

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={(event) => handleMobileNavigation(event, item.to)}
              aria-label={item.ariaLabel || item.label}
              className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
            >
              <span className="mobile-nav-icon-wrap">
                <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
                {itemCount !== null && itemCount !== undefined && itemCount > 0 && (
                  <span className="mobile-nav-count">{itemCount > 99 ? "99+" : itemCount}</span>
                )}
              </span>
              <span className="mobile-nav-label">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {mobileMoreOpen && (
        <>
          <button
            type="button"
            className="mobile-more-backdrop"
            aria-label="Close More menu"
            onClick={() => setMobileMoreOpen(false)}
          />
          <section
            className="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-title"
          >
            <div className="mobile-more-grabber" aria-hidden="true" />
            <header className="mobile-more-header">
              <div>
                <p>FACILITYFIX WORKSPACE</p>
                <h2 id="mobile-more-title">More</h2>
              </div>
              <button
                type="button"
                className="mobile-more-close"
                aria-label="Close More menu"
                onClick={() => setMobileMoreOpen(false)}
              >×</button>
            </header>

            <nav className="mobile-more-grid" aria-label="More workspace pages">
              {moreNavigation.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  onClick={(event) => handleMobileNavigation(event, item.to)}
                  className={({ isActive }) => `mobile-more-link ${isActive ? "active" : ""}`}
                >
                  <span className="mobile-more-link-icon" aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="mobile-more-footer">
              <div className="mobile-more-identity">
                <div className="mobile-more-avatar">
                  {user.profilePhotoUrl ? (
                    <img src={user.profilePhotoUrl} alt="" />
                  ) : (
                    (user.name || "U").charAt(0).toUpperCase()
                  )}
                </div>
                <div>
                  <strong>{user.name || "User"}</strong>
                  <span>{accountSubtitle(user)}</span>
                </div>
              </div>
              <button
                type="button"
                className="mobile-more-signout"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onLogout();
                }}
              >
                Sign out
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function PublicLayout({ children }) {
  return (
    <div className="public-layout">
      <header className="public-header">
        <div className="public-brand">
          <div className="brand-mark"><img src="/favicon.svg" alt="" aria-hidden="true" /></div>
          <div>
            <h1>FacilityFix</h1>
            <p>Building Maintenance</p>
          </div>
        </div>

        <span className="public-tagline">
          Report issues. Track repairs. Keep facilities running.
        </span>
      </header>

      <main className="public-content">{children}</main>

      <footer className="public-footer">
        FacilityFix · Building Maintenance
      </footer>
    </div>
  );
}

function App() {
  const [session, setSession] = useState(() => {
    const token = sessionStorage.getItem("facilityfix_token");
    const savedUser = sessionStorage.getItem("facilityfix_user");

    if (!token || !savedUser) {
      return { token: null, user: null };
    }

    try {
      return {
        token,
        user: JSON.parse(savedUser),
      };
    } catch {
      sessionStorage.removeItem("facilityfix_token");
      sessionStorage.removeItem("facilityfix_user");
      return { token: null, user: null };
    }
  });

  const [sessionId, setSessionId] = useState(() => (
    sessionStorage.getItem("facilityfix_session_id") || ""
  ));
  const [idleExpiresAt, setIdleExpiresAt] = useState(() => (
    sessionStorage.getItem("facilityfix_idle_expires_at") || ""
  ));
  const [idleTimeoutMs, setIdleTimeoutMs] = useState(() => (
    readStoredDuration("facilityfix_idle_timeout_ms", DEFAULT_SESSION_IDLE_TIMEOUT_MS)
  ));
  const [idleWarningBeforeMs, setIdleWarningBeforeMs] = useState(() => (
    readStoredDuration("facilityfix_idle_warning_before_ms", DEFAULT_SESSION_WARNING_BEFORE_MS)
  ));
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(() => {
    const storedOffset = Number(sessionStorage.getItem("facilityfix_server_clock_offset_ms"));
    return Number.isFinite(storedOffset) ? storedOffset : 0;
  });
  const [ticketCount, setTicketCount] = useState(null);
  const [, setUnreadCount] = useState(0);
  const [logoutWarning, setLogoutWarning] = useState("");
  const [logoutNotice, setLogoutNotice] = useState("");
  const [loginWelcomeMessage, setLoginWelcomeMessage] = useState("");
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [logoutSubmitting, setLogoutSubmitting] = useState(false);
  const [theme, setTheme] = useState(getSavedTheme);
  const [managerSetup, setManagerSetup] = useState({
    token: null,
    status: null,
    error: "",
  });
  const [managerSetupRetry, setManagerSetupRetry] = useState(0);
  const { token, user } = session;
  const sessionRef = useRef(session);

  useEffect(() => {
    if (!loginWelcomeMessage) return undefined;

    const timeout = window.setTimeout(() => {
      setLoginWelcomeMessage("");
    }, 5000);

    return () => window.clearTimeout(timeout);
  }, [loginWelcomeMessage]);

  const expireSessionLocally = useCallback((message) => {
    const activeSession = sessionRef.current;
    if (activeSession.token) clearSessionCache(activeSession.token);
    if (sessionId) {
      try {
        localStorage.removeItem(`facilityfix_idle_expiry_${sessionId}`);
      } catch {
        // Local sign-out still proceeds if storage is unavailable.
      }
    }

    sessionStorage.removeItem("facilityfix_token");
    sessionStorage.removeItem("facilityfix_user");
        sessionStorage.removeItem("facilityfix_session_id");
    sessionStorage.removeItem("facilityfix_idle_expires_at");
    sessionStorage.removeItem("facilityfix_idle_timeout_ms");
    sessionStorage.removeItem("facilityfix_idle_warning_before_ms");
    sessionStorage.removeItem("facilityfix_server_clock_offset_ms");
    setIdleTimeoutMs(DEFAULT_SESSION_IDLE_TIMEOUT_MS);
    setIdleWarningBeforeMs(DEFAULT_SESSION_WARNING_BEFORE_MS);
    setServerClockOffsetMs(0);

    const signedOutSession = { token: null, user: null };
    sessionRef.current = signedOutSession;
    setSession(signedOutSession);
    setSessionId("");
    setIdleExpiresAt("");
    setTicketCount(null);
    setUnreadCount(0);
    setLogoutWarning(message || "");
  }, [sessionId]);

  const {
    warningVisible: idleWarningVisible,
    secondsRemaining: idleSecondsRemaining,
    isExtending: isSessionExtending,
    extendError: sessionExtendError,
    staySignedIn,
  } = useIdleSession({
    token,
    sessionId,
    idleExpiresAt,
    serverClockOffsetMs,
    warningBeforeMs: idleWarningBeforeMs,
    onExpire: expireSessionLocally,
  });

  useEffect(() => {
    if (!token || user?.role !== "manager") return undefined;

    let active = true;

    async function loadManagerSetupStatus() {
      try {
        const response = await fetch(API_URLS.facility + "/setup/status", {
          headers: { Authorization: "Bearer " + token },
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || "Unable to check facility setup.");
        }

        if (active) {
          setManagerSetup({ token, status: data, error: "" });
        }
      } catch (err) {
        if (active) {
          setManagerSetup({
            token,
            status: null,
            error: err.message || "Unable to check facility setup.",
          });
        }
      }
    }

    loadManagerSetupStatus();

    return () => {
      active = false;
    };
  }, [token, user?.role, managerSetupRetry]);

  useEffect(() => {
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

    function applyTheme() {
      const resolvedTheme =
        theme === "system" ? (systemTheme.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.theme = resolvedTheme;
      document.documentElement.style.colorScheme = resolvedTheme;
    }

    applyTheme();

    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The selected theme still applies for this visit if storage is unavailable.
    }

    if (theme !== "system") return undefined;

    systemTheme.addEventListener("change", applyTheme);
    return () => systemTheme.removeEventListener("change", applyTheme);
  }, [theme]);

  const refreshTicketCount = useCallback(async (force = false) => {
    if (!token || user?.role !== "reporter") {
      return;
    }

    try {
      const data = await fetchSessionCache(
        token,
        "tickets:reporter",
        async () => {
          const response = await fetch(TICKETS_API, {
            headers: { Authorization: `Bearer ${token}` },
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.message || "Could not load ticket count.");
          }

          const tickets = await response.json();
          return Array.isArray(tickets) ? tickets : [];
        },
        { force },
      );

      setTicketCount(data.length);
    } catch {
      // Keep the last known count if a refresh is temporarily unavailable.
    }
  }, [token, user?.role]);

  useEffect(() => {
    void Promise.resolve().then(refreshTicketCount);
  }, [refreshTicketCount]);

  const refreshUnreadCount = useCallback(async () => {
    if (!token) return;

    try {
      const response = await fetch(
        `${API_URLS.base}/notifications?filter=all&limit=1`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      if (!response.ok) return;

      const data = await response.json();
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch {
      // Keep the last known unread count if the Inbox is temporarily unavailable.
    }
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;

    void Promise.resolve().then(refreshUnreadCount);

    const interval = setInterval(() => {
      if (!document.hidden) refreshUnreadCount();
    }, 60000);
    const refreshWhenVisible = () => {
      if (!document.hidden) refreshUnreadCount();
    };

    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [token, refreshUnreadCount]);

  function handleLogin(newToken, newUser, loginSession) {
    const firstName =
      typeof newUser?.name === "string"
        ? newUser.name.trim().split(/\s+/)[0]
        : "";

    setLoginWelcomeMessage(`Welcome back, ${firstName || "there"}!`);

    if (sessionRef.current.token && sessionRef.current.token !== newToken) {
      clearSessionCache(sessionRef.current.token);
    }

    const accountAppearance = newUser?.preferences?.appearance;
    if (["light", "dark", "system"].includes(accountAppearance)) {
      setTheme(accountAppearance);
    }

    const nextSessionId = loginSession?.id || "";
    const nextIdleExpiresAt = loginSession?.idleExpiresAt || "";
    const nextIdleTimeoutMs =
      Number.isFinite(loginSession?.idleTimeoutMs) && loginSession.idleTimeoutMs > 0
        ? loginSession.idleTimeoutMs
        : DEFAULT_SESSION_IDLE_TIMEOUT_MS;
    const nextIdleWarningBeforeMs =
      Number.isFinite(loginSession?.warningBeforeMs) && loginSession.warningBeforeMs > 0
        ? loginSession.warningBeforeMs
        : DEFAULT_SESSION_WARNING_BEFORE_MS;
    const loginServerTime = Date.parse(loginSession?.serverTime || "");
    const nextServerClockOffsetMs = Number.isFinite(loginServerTime)
      ? loginServerTime - Date.now()
      : 0;

    const nextSession = { token: newToken, user: newUser };
        if (newUser?.role !== "reporter") setTicketCount(null);
    sessionRef.current = nextSession;
    sessionStorage.setItem("facilityfix_token", newToken);
    sessionStorage.setItem("facilityfix_user", JSON.stringify(newUser));
    sessionStorage.setItem("facilityfix_session_id", nextSessionId);
    sessionStorage.setItem("facilityfix_idle_expires_at", nextIdleExpiresAt);
    sessionStorage.setItem("facilityfix_idle_timeout_ms", String(nextIdleTimeoutMs));
    sessionStorage.setItem(
      "facilityfix_idle_warning_before_ms",
      String(nextIdleWarningBeforeMs),
    );
    sessionStorage.setItem(
      "facilityfix_server_clock_offset_ms",
      String(nextServerClockOffsetMs),
    );
    setSessionId(nextSessionId);
    setIdleExpiresAt(nextIdleExpiresAt);
    setIdleTimeoutMs(nextIdleTimeoutMs);
    setIdleWarningBeforeMs(nextIdleWarningBeforeMs);
    setServerClockOffsetMs(nextServerClockOffsetMs);
    setLogoutWarning("");
    setLogoutNotice("");
    setSession(nextSession);
  }

  const handleUserUpdated = useCallback((updatedUser) => {
    const currentSession = sessionRef.current;

    if (!currentSession.user || !currentSession.token) return;

    const nextSession = {
      ...currentSession,
      user: {
        ...currentSession.user,
        ...updatedUser,
        preferences: {
          ...(currentSession.user.preferences || {}),
          ...(updatedUser.preferences || {}),
        },
      },
    };

    const accountAppearance = updatedUser?.preferences?.appearance;
    if (["light", "dark", "system"].includes(accountAppearance)) {
      setTheme(accountAppearance);
    }

    sessionRef.current = nextSession;
    sessionStorage.setItem(
      "facilityfix_user",
      JSON.stringify(nextSession.user),
    );
    setSession(nextSession);
  }, []);

  const handleThemeChange = useCallback((appearance) => {
    handleUserUpdated({ preferences: { appearance } });
  }, [handleUserUpdated]);

  const refreshCurrentUser = useCallback(async () => {
    if (!token) return;

    try {
      const response = await fetch(`${API_URLS.auth}/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        if (
          response.status === 401 &&
          sessionRef.current.token === token
        ) {
          // A backend-rejected session must be cleared locally as well.
          expireSessionLocally("Your session has ended. Please log in again.");
        }

        return;
      }

      const data = await response.json();

      if (data.user) {
        handleUserUpdated(data.user);
      }
    } catch {
      // Keep the last known profile visible if a refresh is temporarily unavailable.
    }
  }, [token, handleUserUpdated, expireSessionLocally]);

  useEffect(() => {
    if (!token) return undefined;

    void Promise.resolve().then(refreshCurrentUser);

    const interval = setInterval(() => {
      if (!document.hidden) refreshCurrentUser();
    }, 120000);
    const refreshWhenVisible = () => {
      if (!document.hidden) refreshCurrentUser();
    };

    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [token, refreshCurrentUser]);

  function requestLogout() {
    setLogoutDialogOpen(true);
  }

  async function handleLogout() {
    let revocationFailed = false;

    try {
      const response = await fetch(`${API_URLS.auth}/logout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        revocationFailed = true;
      }
    } catch {
      revocationFailed = true;
    } finally {
      // Always end the local session, even if the network is unavailable.
      expireSessionLocally(
        revocationFailed
          ? "You have been signed out on this device, but the server could not confirm session revocation. Your previous token may remain valid until it expires."
          : "",
      );
    }

    return !revocationFailed;
  }

  async function confirmLogout() {
    if (logoutSubmitting) return;
    setLogoutSubmitting(true);

    try {
      const revoked = await handleLogout();
      setLogoutDialogOpen(false);
      setLogoutNotice(revoked ? "You’ve signed out successfully." : "");
    } finally {
      setLogoutSubmitting(false);
    }
  }

  const routes = (
    <Routes>
      <Route
        path="/"
        element={<Navigate to={user ? homeFor(user) : "/login"} replace />}
      />

      <Route
        path="/login"
        element={
          user ? (
            <Navigate to={homeFor(user)} replace />
          ) : (
            <LoginPage onLogin={handleLogin} />
          )
        }
      />

      <Route
        path="/register"
        element={
          user ? <Navigate to={homeFor(user)} replace /> : <RegisterPage />
        }
      />

      <Route
        path="/request-status"
        element={
          user ? (
            <Navigate to={homeFor(user)} replace />
          ) : (
            <RequestStatusPage />
          )
        }
      />
      <Route
        path="/verify-email"
        element={
          <VerifyEmailPage
            onUserUpdated={handleUserUpdated}
            isSignedIn={Boolean(user)}
          />
        }
      />

      <Route
        path="/facility-setup"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <FacilitySetupPage
              token={token}
              onComplete={() => setManagerSetup({
                token,
                status: { exists: true, setupStatus: "complete" },
                error: "",
              })}
            />
          </RequireAuth>
        }
      />

      {/* Manager routes: each menu item opens a separate screen. */}
      <Route
        path="/manager"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <Navigate to={homeFor(user)} replace />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/overview"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <ManagerPage token={token} view="overview" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/new-tickets"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <ManagerPage token={token} view="new-tickets" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/tickets"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <ManagerPage token={token} view="tickets" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/reporters"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <ManagerPage token={token} view="reporters" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/repairers"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <ManagerPage token={token} view="repairers" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/profile-photo-requests"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <ProfilePhotoRequestsPage token={token} />
          </RequireAuth>
        }
      />
      <Route
        path="/manager/email-change-requests"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <EmailChangeRequestsPage token={token} />
          </RequireAuth>
        }
      />

      <Route
        path="/reports"
        element={
          <RequireAuth user={user} allowedRoles={["manager", "reporter", "repairer"]}>
            <ReportsPage token={token} user={user} />
          </RequireAuth>
        }
      />

      <Route
        path="/inbox"
        element={
          <RequireAuth
            user={user}
            allowedRoles={["manager", "reporter", "repairer"]}
          >
            <InboxPage token={token} user={user} onUnreadCountChange={setUnreadCount} />
          </RequireAuth>
        }
      />

      <Route
        path="/manager/announcements"
        element={
          <RequireAuth user={user} allowedRoles={["manager"]}>
            <AnnouncementsPage token={token} />
          </RequireAuth>
        }
      />

      <Route
        path="/facility"
        element={
          <RequireAuth
            user={user}
            allowedRoles={["manager", "reporter", "repairer"]}
          >
            <FacilityInformationPage token={token} user={user} />
          </RequireAuth>
        }
      />

      <Route
        path="/profile"
        element={
          <RequireAuth
            user={user}
            allowedRoles={["manager", "reporter", "repairer"]}
          >
            <ProfilePage token={token} onUserUpdated={handleUserUpdated} />
          </RequireAuth>
        }
      />

      <Route
        path="/settings"
        element={
          <RequireAuth
            user={user}
            allowedRoles={["manager", "reporter", "repairer"]}
          >
            <SettingsPage
              theme={theme}
              token={token}
              user={user}
              onThemeChange={handleThemeChange}
              onDefaultWorkspaceChange={(defaultWorkspace) =>
                handleUserUpdated({ preferences: { defaultWorkspace } })
              }
              onInboxPreferencesChange={(inbox) =>
                handleUserUpdated({ preferences: { inbox } })
              }
              onLogout={requestLogout}
            />
          </RequireAuth>
        }
      />

      {/* Reporter routes. */}
      <Route
        path="/report"
        element={
          <RequireAuth user={user} allowedRoles={["reporter"]}>
            <Navigate to={homeFor(user)} replace />
          </RequireAuth>
        }
      />
      <Route
        path="/report/overview"
        element={
          <RequireAuth user={user} allowedRoles={["reporter"]}>
            <OverviewPage token={token} role="reporter" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/report/new"
        element={
          <RequireAuth user={user} allowedRoles={["reporter"]}>
            <ReporterPage token={token} onTicketsChanged={refreshTicketCount} />
          </RequireAuth>
        }
      />
      <Route
        path="/report/tickets/:ticketId"
        element={
          <RequireAuth user={user} allowedRoles={["reporter"]}>
            <ReporterTicketProgressPage token={token} />
          </RequireAuth>
        }
      />
      <Route
        path="/report/tickets"
        element={
          <RequireAuth user={user} allowedRoles={["reporter"]}>
            <TicketsPage token={token} title="My Tickets" />
          </RequireAuth>
        }
      />
      <Route
        path="/report/board"
        element={
          <RequireAuth user={user} allowedRoles={["reporter"]}>
            <FacilityBoardPage token={token} />
          </RequireAuth>
        }
      />

      {/* Repairer routes. */}
      <Route
        path="/repairer"
        element={
          <RequireAuth user={user} allowedRoles={["repairer"]}>
            <Navigate to={homeFor(user)} replace />
          </RequireAuth>
        }
      />
      <Route
        path="/repairer/overview"
        element={
          <RequireAuth user={user} allowedRoles={["repairer"]}>
            <OverviewPage token={token} role="repairer" user={user} />
          </RequireAuth>
        }
      />
      <Route
        path="/repairer/jobs"
        element={
          <RequireAuth user={user} allowedRoles={["repairer"]}>
            <RepairerPage token={token} />
          </RequireAuth>
        }
      />
      <Route
        path="/repairer/history"
        element={
          <RequireAuth user={user} allowedRoles={["repairer"]}>
            <RepairerHistoryPage token={token} />
          </RequireAuth>
        }
      />

      <Route
        path="*"
        element={<Navigate to={user ? homeFor(user) : "/login"} replace />}
      />
    </Routes>
  );

  return (
    <div className={user ? "app app-authenticated" : "app app-public"}>
      {user && idleWarningVisible && (
        <div className="idle-session-overlay" role="presentation">
          <section
            className="idle-session-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="idle-session-title"
          >
            <p className="eyebrow">SESSION SECURITY</p>
            <h2 id="idle-session-title">Are you still using FacilityFix?</h2>
            <p className="idle-session-description">
              For security, FacilityFix signs you out after {Math.round(idleTimeoutMs / 60000)}{" "}
              {Math.round(idleTimeoutMs / 60000) === 1 ? "minute" : "minutes"} without detected activity.
            </p>
            <p className="idle-session-timer" role="timer" aria-live="off" aria-atomic="true">
              Time remaining:{" "}
              <strong>
                {Math.floor(idleSecondsRemaining / 60)}:
                {String(idleSecondsRemaining % 60).padStart(2, "0")}
              </strong>
            </p>
            {sessionExtendError && (
              <p className="idle-session-error" role="alert">
                {sessionExtendError}
              </p>
            )}
            <button
              className="idle-session-continue"
              type="button"
              disabled={isSessionExtending}
              onClick={staySignedIn}
            >
              {isSessionExtending ? "Extending session…" : "Stay signed in"}
            </button>
          </section>
        </div>
      )}

      {!user && logoutWarning && (
        <p className="error-message" role="alert">
          {logoutWarning}
        </p>
      )}

      {!user && logoutNotice && (
        <p className="success-message" role="status">
          {logoutNotice}
        </p>
      )}

      {user ? (
        <DashboardShell
          token={token}
          user={user}
          ticketCount={ticketCount}
          onUnreadCountChange={setUnreadCount}
          onLogout={requestLogout}
          welcomeMessage={loginWelcomeMessage}
        >
          {user.role === "manager" ? (
            <ManagerFacilityGate
              user={user}
              token={token}
              setupState={managerSetup}
              onRetry={() => {
                setManagerSetup({ token: null, status: null, error: "" });
                setManagerSetupRetry((current) => current + 1);
              }}
            >
              {routes}
            </ManagerFacilityGate>
          ) : routes}
        </DashboardShell>
      ) : (
        <PublicLayout>{routes}</PublicLayout>
      )}

      <ConfirmationModal
        open={logoutDialogOpen}
        title="Sign out of FacilityFix?"
        description="Are you sure you want to sign out? You’ll need to log in again to access your workspace."
        confirmLabel="Sign out"
        cancelLabel="Stay signed in"
        onConfirm={confirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
        isLoading={logoutSubmitting}
        variant="primary"
      />
    </div>
  );
}

export default App;
