"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";

interface UnreadRepliesContextValue {
  unreadCount: number;
  setUnreadCount: (n: number) => void;
  refreshUnread: () => void;
}

const UnreadRepliesContext = createContext<UnreadRepliesContextValue>({
  unreadCount: 0,
  setUnreadCount: () => {},
  refreshUnread: () => {},
});

/** Shares the unread reply count between the Replies Inbox and sidebar navigation. */
export function UnreadRepliesProvider({ children }: { children: ReactNode }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.unreadRepliesCount().then(
      (r) => {
        if (!cancelled) setUnreadCount(r.unreadCount);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  const refreshUnread = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  return (
    <UnreadRepliesContext.Provider value={{ unreadCount, setUnreadCount, refreshUnread }}>
      {children}
    </UnreadRepliesContext.Provider>
  );
}

export function useUnreadReplies(): UnreadRepliesContextValue {
  return useContext(UnreadRepliesContext);
}
