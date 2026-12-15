import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_URLS } from "../config/api";
import { getSessionCache, setSessionCache } from "../utils/sessionCache";
import LoadingSpinner from "./LoadingSpinner";

const API = API_URLS.base;
const MAX_ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;
const MAX_MESSAGE_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const MAX_MESSAGE_ATTACHMENTS = 3;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMessageDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

function conversationKey(ticketId, type, conversationId = "") {
  return `${ticketId}:${type}:${conversationId || ""}`;
}

function MessagesInboxPanel({ token, user, onUnreadCountChange, initialConversation = null, floating = false, onClose }) {
  const location = useLocation();
  const navigate = useNavigate();
  const searchInputId = useId();
  const attachmentInputId = useId();
  const [filter, setFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const conversationCacheKey = `messages:${filter}`;
  const initialConversationCache = getSessionCache(token, conversationCacheKey)?.data;
  const [conversations, setConversations] = useState(
    initialConversationCache?.conversations || [],
  );
  const conversationRequestVersionRef = useRef(0);
  const conversationPageRef = useRef(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
  const [selected, setSelected] = useState(initialConversation);
  const selectedRef = useRef(selected);
  const [drafts, setDrafts] = useState({});
  const [attachmentDrafts, setAttachmentDrafts] = useState({});
  const selectedConversationKey = selected
    ? conversationKey(selected.ticketId, selected.type, selected.conversationId)
    : "";
  const draft = selected ? drafts[selectedConversationKey] || "" : "";
  const selectedAttachments = selected
    ? attachmentDrafts[selectedConversationKey] || []
    : [];
  const threadRequestVersionRef = useRef(0);
  const [ticket, setTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const messageHistoryRef = useRef(null);
  const shouldScrollLatestRef = useRef(false);
  const hasLoadedOlderMessagesRef = useRef(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [nextMessageCursor, setNextMessageCursor] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingList, setLoadingList] = useState(() => !initialConversationCache);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [threadError, setThreadError] = useState("");
  const [unread, setUnread] = useState(false);
  const [canMarkRead, setCanMarkRead] = useState(false);

  const isReporter = user?.role === "reporter";
  const markOnOpen =
    user?.preferences?.inbox?.markMessagesReadOnOpen !== false;

  const refreshNotificationUnreadCount = useCallback(async () => {
    try {
      const response = await fetch(
        `${API}/notifications?filter=all&limit=1`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) return;
      const data = await response.json();
      onUnreadCountChange?.(Number(data.unreadCount) || 0);
    } catch {
      // Keep the last known Inbox badge while notifications are unavailable.
    }
  }, [token, onUnreadCountChange]);

  const loadConversations = useCallback(async ({ page = 1 } = {}) => {
    const requestVersion = ++conversationRequestVersionRef.current;
    setError("");

    try {
      const response = await fetch(
        `${API}/messages/conversations?type=${filter}&page=${page}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(20000),
        },
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Unable to load Messages.");
      }

      if (requestVersion !== conversationRequestVersionRef.current) return;

      const nextConversations = data.conversations || [];
      conversationPageRef.current = page;
      setHasMoreConversations(Boolean(data.hasMore));
      setConversations(nextConversations);
      setSessionCache(token, conversationCacheKey, {
        conversations: nextConversations,
        hasMore: Boolean(data.hasMore),
        page,
      });
    } catch (err) {
      if (requestVersion === conversationRequestVersionRef.current) {
        setError(err.name === "TimeoutError"
          ? "Messages are taking too long to load. Check your connection and try again."
          : err.message || "Unable to load Messages.");
      }
    } finally {
      if (requestVersion === conversationRequestVersionRef.current) {
        setLoadingList(false);
      }
    }
  }, [token, filter, conversationCacheKey]);

  const loadThread = useCallback(async (selection) => {
    if (!selection?.ticketId || !selection?.type) return;

    const requestVersion = ++threadRequestVersionRef.current;
    hasLoadedOlderMessagesRef.current = false;
    shouldScrollLatestRef.current = true;
    setLoadingThread(true);
    setThreadError("");

    try {
      const params = new URLSearchParams({ type: selection.type });
      if (selection.conversationId) {
        params.set("conversationId", selection.conversationId);
      }
      const response = await fetch(
        `${API}/messages/tickets/${selection.ticketId}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Unable to open this conversation.");
      }

      if (
        requestVersion !== threadRequestVersionRef.current ||
        selectedRef.current?.ticketId !== selection.ticketId ||
        selectedRef.current?.type !== selection.type ||
        (selection.conversationId &&
          selectedRef.current?.conversationId !== selection.conversationId)
      ) {
        return;
      }

      const resolvedConversationId = data.conversationId || selection.conversationId || "";

      setTicket({
        ...(data.ticket || {}),
        privateReporter: data.privateReporter || null,
      });
      setMessages(data.messages || []);

      if (selection.type === "private" && data.conversationId) {
        setSelected((current) => (
          current?.ticketId === selection.ticketId &&
          current?.type === "private" &&
          (!selection.conversationId || current.conversationId === selection.conversationId)
            ? { ...current, conversationId: data.conversationId }
            : current
        ));

        if (!floating && !selection.conversationId) {
          navigate(
            `/inbox?view=messages&ticketId=${encodeURIComponent(selection.ticketId)}&type=private&conversationId=${encodeURIComponent(data.conversationId)}`,
            { replace: true },
          );
        }
      }
      setHasOlderMessages(Boolean(data.hasMore));
      setNextMessageCursor(data.nextCursor || null);
      setUnread(Boolean(data.unread));
      setCanMarkRead(Boolean(data.canMarkRead));

      if (markOnOpen) {
        setConversations((current) => current.map((item) =>
          item.ticketId === selection.ticketId &&
          item.type === selection.type &&
          (selection.type !== "private" ||
            item.conversationId === resolvedConversationId)
            ? { ...item, unread: false }
            : item
        ));
        refreshNotificationUnreadCount();
      }
    } catch (err) {
      if (
        requestVersion === threadRequestVersionRef.current &&
        selectedRef.current?.ticketId === selection.ticketId &&
        selectedRef.current?.type === selection.type &&
        (!selection.conversationId ||
          selectedRef.current?.conversationId === selection.conversationId)
      ) {
        setTicket(null);
        setMessages([]);
        setHasOlderMessages(false);
        setNextMessageCursor(null);
        setThreadError(err.message || "Unable to open this conversation.");
      }
    } finally {
      if (requestVersion === threadRequestVersionRef.current) {
        setLoadingThread(false);
      }
    }
  }, [token, markOnOpen, refreshNotificationUnreadCount, floating, navigate]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    let active = true;
    const cached = getSessionCache(token, conversationCacheKey)?.data;

    // Defer cache hydration out of the effect body so it does not cause a
    // synchronous cascading render. The cached list still appears before the
    // network request normally completes.
    void Promise.resolve().then(() => {
      if (!active) return;

      if (cached) {
        setConversations(cached.conversations || []);
        conversationPageRef.current = cached.page || 1;
        setHasMoreConversations(Boolean(cached.hasMore));
        setLoadingList(false);
      } else {
        setConversations([]);
        setLoadingList(true);
      }
    });

    void Promise.resolve().then(() => {
      if (active) return loadConversations({ page: 1 });
      return undefined;
    });

    const refresh = () => {
      if (!document.hidden) loadConversations({ page: conversationPageRef.current });
    };
    const interval = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);

    return () => {
      active = false;
      conversationRequestVersionRef.current += 1;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [loadConversations, token, conversationCacheKey]);

  useEffect(() => {
    if (floating) return;

    const params = new URLSearchParams(location.search);
    const ticketId = params.get("ticketId");
    const type = params.get("type");

    if (params.get("view") === "messages" && ticketId &&
        ["public", "internal", "private"].includes(type)) {
      const conversationId = params.get("conversationId") || "";
      void Promise.resolve().then(() => {
        setSelected((current) =>
          current?.ticketId === ticketId &&
          current?.type === type &&
          (current?.conversationId || "") === conversationId
            ? current
            : { ticketId, type, conversationId }
        );
      });
    } else {
      void Promise.resolve().then(() => setSelected(null));
    }
  }, [location.search, floating]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (selected) return loadThread(selected);
      return undefined;
    });
  }, [selected, loadThread]);

  const clearRevokedConversation = useCallback((selection, status) => {
    if (
      ![401, 403, 404].includes(status) ||
      selectedRef.current?.ticketId !== selection.ticketId ||
      selectedRef.current?.type !== selection.type ||
      (selection.conversationId &&
        selectedRef.current?.conversationId !== selection.conversationId)
    ) {
      return false;
    }

    threadRequestVersionRef.current += 1;
    hasLoadedOlderMessagesRef.current = false;
    setTicket(null);
    setMessages([]);
    setHasOlderMessages(false);
    setNextMessageCursor(null);
    setSelected(null);
    setThreadError("");

    if (status === 401) {
      setConversations([]);
      setError("Your session has expired. Sign in again to continue.");
    } else {
      loadConversations();
    }

    if (floating) {
      onClose?.();
    } else {
      navigate("/inbox?view=messages", { replace: true });
    }
    return true;
  }, [loadConversations, navigate, floating, onClose]);

  const refreshOpenThread = useCallback(async (selection) => {
    if (!selection?.ticketId || !selection?.type || document.hidden) return;

    try {
      const params = new URLSearchParams({ type: selection.type });
      if (selection.conversationId) {
        params.set("conversationId", selection.conversationId);
      }
      const response = await fetch(
        `${API}/messages/tickets/${selection.ticketId}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await response.json().catch(() => ({}));

      if (
        selectedRef.current?.ticketId !== selection.ticketId ||
        selectedRef.current?.type !== selection.type ||
        (selection.conversationId &&
          selectedRef.current?.conversationId !== selection.conversationId)
      ) {
        return;
      }

      if (!response.ok) {
        clearRevokedConversation(selection, response.status);
        return;
      }

      setTicket({
        ...(data.ticket || {}),
        privateReporter: data.privateReporter || null,
      });
      const historyContainer = messageHistoryRef.current;
      const isNearLatest = !historyContainer ||
        historyContainer.scrollHeight - historyContainer.scrollTop - historyContainer.clientHeight < 100;
      shouldScrollLatestRef.current = isNearLatest;

      const latestMessages = data.messages || [];

      if (!hasLoadedOlderMessagesRef.current) {
        setMessages(latestMessages);
        setHasOlderMessages(Boolean(data.hasMore));
        setNextMessageCursor(data.nextCursor || null);
      } else {
        setMessages((current) => {
          const oldestLatestMessage = latestMessages[0] || null;
          const oldestLatestTime = oldestLatestMessage
            ? new Date(oldestLatestMessage.createdAt).getTime()
            : null;
          const latestIds = new Set(latestMessages.map((message) => message.id));
          const previouslyLoadedOlder = oldestLatestMessage
            ? current.filter((message) => {
                if (latestIds.has(message.id)) return false;

                const messageTime = new Date(message.createdAt).getTime();
                return (
                  messageTime < oldestLatestTime ||
                  (messageTime === oldestLatestTime && message.id < oldestLatestMessage.id)
                );
              })
            : current;

          return [...previouslyLoadedOlder, ...latestMessages];
        });
      }

      setUnread(Boolean(data.unread));
      setCanMarkRead(Boolean(data.canMarkRead));
    } catch {
      // Preserve the open thread if a background refresh is temporarily unavailable.
    }
  }, [token, clearRevokedConversation]);

  const latestMessageId = messages[messages.length - 1]?.id;

  useEffect(() => {
    if (!shouldScrollLatestRef.current || !messageHistoryRef.current) return;

    messageHistoryRef.current.scrollTop = messageHistoryRef.current.scrollHeight;
    shouldScrollLatestRef.current = false;
  }, [latestMessageId]);

  useEffect(() => {
    if (!selected) return undefined;

    const refresh = () => refreshOpenThread(selected);
    const interval = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [selected, refreshOpenThread]);

  async function loadMoreConversations() {
    if (loadingMoreConversations || !hasMoreConversations) return;
    setLoadingMoreConversations(true);
    try {
      await loadConversations({ page: conversationPageRef.current + 1 });
    } finally {
      setLoadingMoreConversations(false);
    }
  }

  function openConversation(item) {
    const next = {
      ticketId: item.ticketId,
      type: item.type,
      conversationId: item.conversationId || "",
    };
    setSelected(next);
    if (!floating) {
      navigate(
        `/inbox?view=messages&ticketId=${encodeURIComponent(item.ticketId)}&type=${item.type}` +
          (next.conversationId ? `&conversationId=${encodeURIComponent(next.conversationId)}` : ""),
        { replace: true },
      );
    }
  }

  function closeConversation() {
    threadRequestVersionRef.current += 1;
    hasLoadedOlderMessagesRef.current = false;
    setSelected(null);
    setTicket(null);
    setMessages([]);
    setLoadingThread(false);
    setThreadError("");

    if (floating) {
      onClose?.();
    } else {
      navigate("/inbox?view=messages", { replace: true });
    }
  }

  async function loadOlderMessages() {
    if (!selected || !nextMessageCursor || loadingOlder) return;
    const selection = selected;

    shouldScrollLatestRef.current = false;
    setLoadingOlder(true);
    setThreadError("");

    try {
      const params = new URLSearchParams({
        type: selected.type,
        before: nextMessageCursor,
      });
      if (selected.conversationId) {
        params.set("conversationId", selected.conversationId);
      }
      const response = await fetch(
        `${API}/messages/tickets/${selected.ticketId}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (clearRevokedConversation(selection, response.status)) return;
        throw new Error(data.message || "Unable to load older messages.");
      }

      if (
        selectedRef.current?.ticketId !== selection.ticketId ||
        selectedRef.current?.type !== selection.type ||
        (selection.conversationId &&
          selectedRef.current?.conversationId !== selection.conversationId)
      ) {
        return;
      }

      hasLoadedOlderMessagesRef.current = true;
      setMessages((current) => [...(data.messages || []), ...current]);
      setHasOlderMessages(Boolean(data.hasMore));
      setNextMessageCursor(data.nextCursor || null);
    } catch (err) {
      setThreadError(err.message || "Unable to load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  }

  function handleAttachmentSelection(event) {
    const incomingFiles = Array.from(event.target.files || []);
    event.target.value = "";

    if (!incomingFiles.length || !selected) return;

    const combinedFiles = [...selectedAttachments, ...incomingFiles];
    const totalBytes = combinedFiles.reduce((total, file) => total + file.size, 0);

    if (combinedFiles.length > MAX_MESSAGE_ATTACHMENTS) {
      setThreadError("Attach no more than 3 files to one message.");
      return;
    }

    const invalidType = incomingFiles.find((file) =>
      !ALLOWED_ATTACHMENT_TYPES.has(file.type),
    );
    if (invalidType) {
      setThreadError("Only JPG, PNG, WebP images and PDF documents are supported.");
      return;
    }

    const oversizedFile = incomingFiles.find((file) =>
      !file.size || file.size > MAX_ATTACHMENT_FILE_BYTES,
    );
    if (oversizedFile) {
      setThreadError("Each attachment must be 10 MB or less.");
      return;
    }

    if (totalBytes > MAX_MESSAGE_ATTACHMENT_BYTES) {
      setThreadError("Attachments must total 15 MB or less.");
      return;
    }

    setThreadError("");
    setAttachmentDrafts((current) => ({
      ...current,
      [selectedConversationKey]: combinedFiles,
    }));
  }

  function removeDraftAttachment(index) {
    if (!selected) return;
    setAttachmentDrafts((current) => ({
      ...current,
      [selectedConversationKey]: selectedAttachments.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  async function sendMessage(event) {
    event.preventDefault();
    const submittedDraft = draft;
    const message = submittedDraft.trim();
    const submittedAttachments = selectedAttachments;

    if ((!message && !submittedAttachments.length) || !selected || sending) return;
    const selection = selected;
    const selectionKey = conversationKey(
      selection.ticketId,
      selection.type,
      selection.conversationId,
    );

    setSending(true);
    setThreadError("");

    try {
      const messageParams = new URLSearchParams({ type: selection.type });
      if (selection.conversationId) {
        messageParams.set("conversationId", selection.conversationId);
      }
      const formData = new FormData();
      formData.append("message", message);
      submittedAttachments.forEach((file) => {
        formData.append("attachments", file);
      });

      const response = await fetch(
        `${API}/messages/tickets/${selection.ticketId}?${messageParams.toString()}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        },
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (clearRevokedConversation(selection, response.status)) return;
        throw new Error(data.message || "Unable to send your message.");
      }

      setDrafts((current) => (
        current[selectionKey] === submittedDraft
          ? { ...current, [selectionKey]: "" }
          : current
      ));
      setAttachmentDrafts((current) => (
        current[selectionKey] === submittedAttachments
          ? { ...current, [selectionKey]: [] }
          : current
      ));

      if (
        selectedRef.current?.ticketId === selection.ticketId &&
        selectedRef.current?.type === selection.type &&
        (!selection.conversationId ||
          selectedRef.current?.conversationId === selection.conversationId)
      ) {
        await loadThread(selection);
      }

      await loadConversations();
    } catch (err) {
      if (
        selectedRef.current?.ticketId === selection.ticketId &&
        selectedRef.current?.type === selection.type &&
        (!selection.conversationId ||
          selectedRef.current?.conversationId === selection.conversationId)
      ) {
        setThreadError(err.message || "Unable to send your message.");
      }
    } finally {
      setSending(false);
    }
  }

  async function markConversationRead() {
    if (!selected || !unread) return;
    const selection = selected;

    try {
      const readParams = new URLSearchParams({ type: selection.type });
      if (selection.conversationId) {
        readParams.set("conversationId", selection.conversationId);
      }
      const response = await fetch(
        `${API}/messages/tickets/${selection.ticketId}/read?${readParams.toString()}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (clearRevokedConversation(selection, response.status)) return;
        throw new Error(data.message || "Unable to mark this conversation as read.");
      }

      setConversations((current) => current.map((item) =>
        item.ticketId === selection.ticketId &&
        item.type === selection.type &&
        (selection.type !== "private" ||
          item.conversationId === selection.conversationId)
          ? { ...item, unread: false }
          : item
      ));

      if (
        selectedRef.current?.ticketId === selection.ticketId &&
        selectedRef.current?.type === selection.type &&
        (selection.type !== "private" ||
          selectedRef.current?.conversationId === selection.conversationId)
      ) {
        setUnread(false);
      }

      refreshNotificationUnreadCount();
    } catch (err) {
      if (
        selectedRef.current?.ticketId === selection.ticketId &&
        selectedRef.current?.type === selection.type &&
        (selection.type !== "private" ||
          selectedRef.current?.conversationId === selection.conversationId)
      ) {
        setThreadError(err.message || "Unable to update this conversation.");
      }
    }
  }

  const unreadConversations = conversations.filter((item) => item.unread).length;
  const channelDescription = filter === "public"
    ? "Shared: the ticket Reporter, Facility Manager and currently assigned Repairer can all read and reply."
    : filter === "internal"
      ? "Manager + Repairer: a work discussion only the Facility Manager and currently assigned Repairer can read."
      : filter === "private"
        ? isReporter
          ? "Private with Manager: only you and authorised Facility Managers can read this chat."
          : "Private with Manager: only the Reporter who started the chat and authorised Facility Managers can read it."
        : "All: every conversation you are allowed to access. Each one is labelled so you can see who can read it.";
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const visibleConversations = conversations.filter((item) => {
    if (unreadOnly && !item.unread) return false;
    if (!normalizedSearch) return true;

    const searchableValues = [
      item.ticketNumber,
      `#${item.ticketNumber ?? ""}`,
      item.location,
      item.status,
      item.reporterName,
      item.privateReporterName,
      item.assignedRepairerName,
      item.type === "internal"
        ? "internal discussion manager repairer"
        : item.type === "private"
          ? "private reporter manager"
          : "shared ticket conversation",
      item.lastMessagePreview,
    ];

    return searchableValues.some((value) =>
      String(value ?? "").toLocaleLowerCase().includes(normalizedSearch)
    );
  });

  function updateDraft(value) {
    if (!selected) return;
    const key = conversationKey(
      selected.ticketId,
      selected.type,
      selected.conversationId,
    );
    setDrafts((current) => ({ ...current, [key]: value }));
  }

  return (
    <section className={
      selected && !floating
        ? "message-inbox-panel has-selected-conversation"
        : "message-inbox-panel"
    }>
      <div className="message-inbox-toolbar">
        <div>
          <h3>Your conversations</h3>
          <p>Chats about your tickets, with clear labels for who can see each one.</p>
        </div>
        <div className="message-inbox-filters" role="group" aria-label="Filter conversations">
          {[
            { value: "all", label: "All" },
            { value: "public", label: "Shared" },
            ...(isReporter ? [] : [{ value: "internal", label: "Manager + Repairer" }]),
            ...(user?.role === "repairer" ? [] : [{ value: "private", label: "Private with Manager" }]),
          ].map((item) => (
            <button
              key={item.value}
              type="button"
              className={filter === item.value ? "message-filter active" : "message-filter"}
              aria-pressed={filter === item.value}
              title={item.value === "public" ? "Visible to the ticket team" : item.value === "internal" ? "Only the Facility Manager and assigned Repairer" : item.value === "private" ? "A private chat with the Facility Manager" : "Every conversation you can access"}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className={unreadOnly ? "message-filter active" : "message-filter"}
            aria-pressed={unreadOnly}
            title="Show conversations with unread messages"
            onClick={() => setUnreadOnly((current) => !current)}
            aria-pressed={unreadOnly}
          >
            Unread{unreadConversations > 0 ? ` (${unreadConversations})` : ""}
          </button>
        </div>
        <p className="message-channel-explainer" aria-live="polite">{channelDescription}</p>
      </div>

      <div className="message-conversation-search">
        <label htmlFor={searchInputId}>Find a conversation</label>
        <div className="message-conversation-search-control">
          <input
            id={searchInputId}
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search by ticket, location or person"
            autoComplete="off"
          />
          {searchQuery && (
            <button
              type="button"
              className="message-conversation-search-clear"
              onClick={() => setSearchQuery("")}
              aria-label="Clear conversation search"
            >
              Clear
            </button>
          )}
        </div>
        <p className="message-conversation-search-count" aria-live="polite">
          Showing {visibleConversations.length} of {conversations.length} conversations
        </p>
      </div>

      {error && (
        <div className="message-list-error" role="alert">
          <p className="error-message">{error}</p>
          <button type="button" onClick={() => { setLoadingList(true); void loadConversations(); }}>
            Try again
          </button>
        </div>
      )}

      <div className="message-inbox-layout">
        <aside className="message-conversation-list" aria-label="Ticket conversations">
          {loadingList ? (
            <div className="message-inbox-loading"><LoadingSpinner label="Loading conversations" /></div>
          ) : visibleConversations.length === 0 ? (
            <p className="message-inbox-empty">
              {conversations.length === 0
                ? "No ticket conversations are available yet."
                : "No conversations match your search or filters."}
            </p>
          ) : visibleConversations.map((item) => (
            <button
              key={conversationKey(item.ticketId, item.type, item.conversationId)}
              type="button"
              className={
                selected?.ticketId === item.ticketId &&
                selected?.type === item.type &&
                (selected?.conversationId || "") === (item.conversationId || "")
                  ? "message-conversation-item selected"
                  : "message-conversation-item"
              }
              onClick={() => openConversation(item)}
            >
              <div className="message-conversation-card-top">
                <strong>Ticket #{item.ticketNumber}</strong>
                <span className={`message-channel-pill ${item.type}`}>
                  {item.type === "internal" ? "Manager + Repairer" : item.type === "private" ? "Private" : "Shared"}
                </span>
                {item.unread && <span className="message-new-label">New</span>}
              </div>
              <span className="message-conversation-location">{item.location}</span>
              <span className="message-conversation-status">{item.status}</span>
              <span className="message-conversation-preview">
                {item.lastMessagePreview || (item.hasMessages ? "Open conversation" : "Start a conversation")}
              </span>
              {item.lastMessageAt && (
                <time dateTime={item.lastMessageAt}>{formatMessageDate(item.lastMessageAt)}</time>
              )}
            </button>
          ))}
          {!loadingList && hasMoreConversations && (
            <button
              type="button"
              className="message-load-more"
              onClick={loadMoreConversations}
              disabled={loadingMoreConversations}
            >
              {loadingMoreConversations
                ? <LoadingSpinner label="Loading more" size="small" />
                : "Load more conversations"}
            </button>
          )}
        </aside>

        <section className="message-thread-panel" aria-label="Selected conversation">
          {!selected ? (
            <div className="message-thread-placeholder">
              <span aria-hidden="true">✉</span>
              <h3>Your messages live here</h3>
              <p>Choose a ticket from the list to read or reply. The label on each chat shows who can see it.</p>
            </div>
          ) : loadingThread ? (
            <div className="message-thread-loading">
              <button
                type="button"
                className="message-back-button"
                onClick={closeConversation}
              >
                ← Back to conversations
              </button>
              <p className="message-inbox-empty">Loading conversation...</p>
            </div>
          ) : threadError && !ticket ? (
            <div className="message-thread-placeholder">
              <p className="error-message" role="alert">{threadError}</p>
              <button type="button" className="message-secondary-button" onClick={() => loadThread(selected)}>
                Try again
              </button>
              <button type="button" className="message-secondary-button" onClick={closeConversation}>
                Back to conversations
              </button>
            </div>
          ) : ticket ? (
            <>
              <header className="message-thread-header">
                <div className="message-thread-title">
                  <button type="button" className="message-back-button" onClick={closeConversation}>
                    ← All messages
                  </button>
                  <h3>Ticket #{ticket.ticketNumber}</h3>
                  <p>{ticket.location} · {ticket.status}</p>
                  <span className={`message-thread-type ${selected.type}`}>
                    {selected.type === "internal"
                      ? "Manager + Repairer"
                      : selected.type === "private"
                        ? isReporter ? "Private · You + Manager" : `Private · ${ticket.privateReporter?.name || "Reporter"} + Manager`
                        : "Shared · Ticket team"}
                  </span>
                  <p className="message-thread-visibility">
                    {selected.type === "internal"
                      ? "Only the Facility Manager and currently assigned Repairer can see this conversation."
                      : selected.type === "private"
                        ? isReporter
                          ? "Only you and authorised Facility Managers can see this conversation."
                          : `Only ${ticket.privateReporter?.name || "the Reporter"} and authorised Facility Managers can see this conversation.`
                        : "Shared with the ticket Reporter, Facility Manager and currently assigned Repairer."}
                  </p>
                </div>
                {unread && canMarkRead && (
                  <button type="button" className="message-secondary-button" onClick={markConversationRead}>
                    Mark as read
                  </button>
                )}
              </header>

              <div
                className="message-thread-history"
                aria-live="polite"
                ref={messageHistoryRef}
              >
                {hasOlderMessages && (
                  <button
                    type="button"
                    className="message-load-older"
                    onClick={loadOlderMessages}
                    disabled={loadingOlder}
                  >
                    {loadingOlder ? "Loading older messages..." : "Load older messages"}
                  </button>
                )}
                {messages.length === 0 ? (
                  <div className="message-thread-placeholder compact">
                    <span aria-hidden="true">✉</span>
                    <h3>No messages yet</h3>
                    <p>Start the conversation below.</p>
                  </div>
                ) : messages.map((item) => (
                  <article
                    key={item.id}
                    className={item.mine ? "ticket-chat-message mine" : "ticket-chat-message"}
                  >
                    <div className="ticket-chat-message-meta">
                      <strong>{item.mine ? "You" : item.sender.name}</strong>
                      <span>{item.sender.role === "manager" ? "Facility Manager" : item.sender.role === "repairer" ? "Repairer" : "Reporter"}</span>
                      <time dateTime={item.createdAt}>{formatMessageDate(item.createdAt)}</time>
                    </div>
                    {item.body && <p>{item.body}</p>}
                    {item.attachments?.length > 0 && (
                      <div className="ticket-chat-attachments" aria-label="Message attachments">
                        {item.attachments.map((attachment) => (
                          attachment.url ? (
                            <a
                              key={attachment.id}
                              className="ticket-chat-attachment"
                              href={attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {attachment.mimeType?.startsWith("image/") ? (
                                <img
                                  className="ticket-chat-attachment-image"
                                  src={attachment.url}
                                  alt={attachment.fileName}
                                  loading="lazy"
                                />
                              ) : (
                                <span className="ticket-chat-attachment-pdf" aria-hidden="true">PDF</span>
                              )}
                              <span className="ticket-chat-attachment-details">
                                <strong>{attachment.fileName}</strong>
                                <small>{formatFileSize(attachment.sizeBytes)}</small>
                              </span>
                            </a>
                          ) : (
                            <div key={attachment.id} className="ticket-chat-attachment unavailable">
                              <span className="ticket-chat-attachment-pdf" aria-hidden="true">FILE</span>
                              <span className="ticket-chat-attachment-details">
                                <strong>{attachment.fileName}</strong>
                                <small>Attachment link unavailable. Reopen the conversation to refresh it.</small>
                              </span>
                            </div>
                          )
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>

              {threadError && <p className="error-message" role="alert">{threadError}</p>}

              <form className="message-composer" onSubmit={sendMessage}>
                <label htmlFor="ticket-message-draft">
                  {selected.type === "private" ? "Private message" : "Message"}
                </label>
                <textarea
                  id="ticket-message-draft"
                  value={draft}
                  onChange={(event) => updateDraft(event.target.value)}
                  placeholder="Write your message..."
                  rows={3}
                  maxLength={4000}
                  required={!selectedAttachments.length}
                  disabled={sending}
                />

                <div className="message-attachment-picker">
                  <input
                    id={attachmentInputId}
                    className="message-attachment-input"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    multiple
                    onChange={handleAttachmentSelection}
                    disabled={sending || selectedAttachments.length >= MAX_MESSAGE_ATTACHMENTS}
                  />
                  <label className="message-attachment-picker-label" htmlFor={attachmentInputId}>
                    Add attachment
                  </label>
                  <span className="message-attachment-limit">
                    Images or PDF · up to 3 files
                  </span>
                </div>

                {selectedAttachments.length > 0 && (
                  <div className="message-attachment-drafts" aria-label="Attachments ready to send">
                    {selectedAttachments.map((file, index) => (
                      <div className="message-attachment-draft" key={`${file.name}:${file.size}:${index}`}>
                        <span className="message-attachment-draft-type">
                          {file.type === "application/pdf" ? "PDF" : "IMG"}
                        </span>
                        <span className="message-attachment-draft-details">
                          <strong>{file.name}</strong>
                          <small>{formatFileSize(file.size)}</small>
                        </span>
                        <button
                          type="button"
                          onClick={() => removeDraftAttachment(index)}
                          disabled={sending}
                          aria-label={`Remove ${file.name}`}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="message-composer-footer">
                  <span>{draft.length}/4000 · {selectedAttachments.length} attached</span>
                  <button
                    type="submit"
                    disabled={(!draft.trim() && !selectedAttachments.length) || sending}
                  >
                    {sending ? "Sending..." : "Send"}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="message-thread-placeholder">
              <p>Select a conversation to continue.</p>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

export default MessagesInboxPanel;
