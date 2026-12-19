import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useApp } from './app';
import { uid } from '../lib/format';

export interface Friend {
  id: string;
  uuid: string;
  name: string;
  skinUrl: string | null;
  headUrl: string | null;
  model: 'classic' | 'slim';
  addedAt: string;
  favorite: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  tone: 'info' | 'ok' | 'warn';
}

export interface ChatMessage {
  id: string;
  from: string;
  fromName: string;
  to: string;
  body: string;
  at: string;
}

interface ChatPayload extends ChatMessage {
  v: 1;
}

interface SocialContextValue {
  friends: Friend[];
  notifications: AppNotification[];
  unreadCount: number;
  chatMessages: Record<string, ChatMessage[]>;
  addFriend: (name: string) => Promise<{ ok: true; friend: Friend } | { ok: false; error: string }>;
  removeFriend: (id: string) => void;
  toggleFavorite: (id: string) => void;
  sendMessage: (
    friendUuid: string,
    body: string,
  ) => Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }>;
  syncMessages: (friendUuid: string) => Promise<{ ok: boolean; error?: string }>;
  pushNotification: (notification: Omit<AppNotification, 'id' | 'at' | 'read'>) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
}

const FRIENDS_KEY = 'flerix.social.friends.v1';
const NOTES_KEY = 'flerix.social.notifications.v1';
const CHAT_KEY = 'flerix.social.chat.v1';
/**
 * Public ntfy relays. One relay blocked browser sends with HTTP 403, so every
 * message is sent to all of them and incoming mail is merged from all of them.
 */
const CHAT_RELAYS = ['https://ntfy.envs.net', 'https://ntfy.mzte.de', 'https://ntfy.sh'];
const RELAY_TIMEOUT_MS = 9000;
const CHAT_LIMIT = 200;

async function relayFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

function cleanUuid(value: string): string {
  return value.replace(/-/g, '').toLowerCase();
}

function readChatMap(): Record<string, ChatMessage[]> {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, ChatMessage[]> = {};
    for (const [key, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      result[key] = list.filter(
        (entry): entry is ChatMessage =>
          Boolean(
            entry &&
              typeof entry === 'object' &&
              typeof (entry as ChatMessage).id === 'string' &&
              typeof (entry as ChatMessage).body === 'string' &&
              typeof (entry as ChatMessage).at === 'string',
          ),
      );
    }
    return result;
  } catch {
    return {};
  }
}

/** Both players hash the same two UUIDs, so they share one private relay topic. */
async function pairTopic(first: string, second: string): Promise<string> {
  const pair = [first, second].sort().join(':');
  const data = new TextEncoder().encode(`flx-chat-v1:${pair}`);
  let hex = '';
  try {
    const digest = await crypto.subtle.digest('SHA-256', data);
    hex = Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    // Deterministic fallback when Web Crypto is not available.
    let a = 0x811c9dc5;
    let b = 0x01000193;
    for (const byte of data) {
      a = Math.imul(a ^ byte, 16777619) >>> 0;
      b = Math.imul(b + byte, 2246822519) >>> 0;
    }
    hex = `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
  }
  return `flxchat-${hex.slice(0, 32)}`;
}

const SocialContext = createContext<SocialContextValue | null>(null);

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

interface ProfileResponse {
  uuid?: string;
  id?: string;
  name?: string;
  skin?: { url?: string | null; model?: string | null } | null;
  head?: string | null;
}

/** Resolves a real Minecraft Java profile (UUID, skin and head) by username. */
async function lookupProfile(username: string): Promise<Friend> {
  const response = await fetch(
    `https://allmcskins.com/api/v1/profile/${encodeURIComponent(username)}`,
    { headers: { Accept: 'application/json' } },
  );
  if (response.status === 404) throw new Error('No Minecraft player has that name.');
  if (!response.ok) throw new Error(`Player lookup failed (${response.status}).`);
  const data = (await response.json()) as ProfileResponse;
  const name = data.name?.trim();
  const uuid = (data.uuid ?? data.id ?? '').replace(/-/g, '');
  if (!name || !uuid) throw new Error('That profile has no Minecraft account.');
  return {
    id: uuid,
    uuid,
    name,
    skinUrl: data.skin?.url ?? null,
    headUrl: data.head ?? null,
    model: data.skin?.model === 'slim' ? 'slim' : 'classic',
    addedAt: new Date().toISOString(),
    favorite: false,
  };
}

export function SocialProvider({ children }: { children: ReactNode }) {
  const { activeAccount } = useApp();
  const [friends, setFriends] = useState<Friend[]>(() => readList<Friend>(FRIENDS_KEY));
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const stored = readList<AppNotification>(NOTES_KEY);
    if (stored.length) return stored;
    return [];
  });
  const [chatMessages, setChatMessages] = useState<Record<string, ChatMessage[]>>(() =>
    readChatMap(),
  );
  const lastAccount = useRef<string | null>(activeAccount?.id ?? null);
  const seeded = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(FRIENDS_KEY, JSON.stringify(friends));
    } catch {
      // Storage may be full or blocked; the list stays in memory.
    }
  }, [friends]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(notifications.slice(0, 60)));
    } catch {
      // Storage may be full or blocked; notifications stay in memory.
    }
  }, [notifications]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(chatMessages));
    } catch {
      // Storage may be full or blocked; chat history stays in memory.
    }
  }, [chatMessages]);

  const pushNotification = useCallback(
    (notification: Omit<AppNotification, 'id' | 'at' | 'read'>) => {
      setNotifications((current) => [
        {
          ...notification,
          id: uid('note'),
          at: new Date().toISOString(),
          read: false,
        },
        ...current,
      ].slice(0, 60));
    },
    [],
  );

  // Record real account changes as notifications instead of showing sample data.
  useEffect(() => {
    const accountId = activeAccount?.id ?? null;
    if (!seeded.current) {
      seeded.current = true;
      if (activeAccount && notifications.length === 0) {
        setNotifications([
          {
            id: uid('note'),
            title: 'Account ready',
            body: `Signed in as ${activeAccount.name}`,
            at: new Date().toISOString(),
            read: false,
            tone: activeAccount.kind === 'microsoft' ? 'ok' : 'info',
          },
        ]);
      }
      lastAccount.current = accountId;
      return;
    }
    if (accountId === lastAccount.current) return;
    lastAccount.current = accountId;
    if (activeAccount) {
      pushNotification({
        title: 'Account switched',
        body: `Now playing as ${activeAccount.name}`,
        tone: 'ok',
      });
    }
  }, [activeAccount, notifications.length, pushNotification]);

  const addFriend = useCallback(
    async (rawName: string): Promise<{ ok: true; friend: Friend } | { ok: false; error: string }> => {
      const name = rawName.trim();
      if (!/^[A-Za-z0-9_]{2,16}$/.test(name)) {
        return { ok: false, error: 'Use a Minecraft username with 2–16 letters, numbers or underscores.' };
      }
      if (friends.some((friend) => friend.name.toLowerCase() === name.toLowerCase())) {
        return { ok: false, error: `${name} is already in your friends list.` };
      }
      try {
        const friend = await lookupProfile(name);
        setFriends((current) =>
          current.some((entry) => entry.id === friend.id) ? current : [friend, ...current],
        );
        pushNotification({
          title: 'Friend added',
          body: `${friend.name} was added to your friends list.`,
          tone: 'ok',
        });
        return { ok: true, friend };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'The player could not be found.',
        };
      }
    },
    [friends, pushNotification],
  );

  const removeFriend = useCallback((id: string) => {
    setFriends((current) => current.filter((friend) => friend.id !== id));
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFriends((current) =>
      current.map((friend) => (friend.id === id ? { ...friend, favorite: !friend.favorite } : friend)),
    );
  }, []);

  const sendMessage = useCallback(
    async (
      friendUuid: string,
      rawBody: string,
    ): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }> => {
      const body = rawBody.trim().slice(0, 500);
      if (!body) return { ok: false, error: 'Write a message first.' };
      if (!activeAccount?.uuid) {
        return { ok: false, error: 'Add an account before sending messages.' };
      }
      const from = cleanUuid(activeAccount.uuid);
      const to = cleanUuid(friendUuid);
      if (from === to) return { ok: false, error: 'You cannot message your own account.' };
      const payload: ChatPayload = {
        v: 1,
        id: uid('msg'),
        from,
        fromName: activeAccount.name,
        to,
        body,
        at: new Date().toISOString(),
      };
      try {
        const topic = await pairTopic(from, to);
        // Resolve as soon as one relay accepts the message; the other relays
        // still receive a copy in the background for redundancy.
        await Promise.any(
          CHAT_RELAYS.map(async (relay) => {
            const response = await relayFetch(`${relay}/${topic}`, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain' },
              body: JSON.stringify(payload),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return relay;
          }),
        );
      } catch (error) {
        const failures =
          error instanceof AggregateError
            ? error.errors.map((entry) =>
                entry instanceof Error ? entry.message : 'network error',
              )
            : ['network error'];
        return {
          ok: false,
          error: `No chat relay accepted the message (${failures.join(', ')}). Check your internet connection and try again.`,
        };
      }
      const message: ChatMessage = {
        id: payload.id,
        from: payload.from,
        fromName: payload.fromName,
        to: payload.to,
        body: payload.body,
        at: payload.at,
      };
      setChatMessages((current) => {
        const list = current[to] ?? [];
        if (list.some((entry) => entry.id === message.id)) return current;
        return { ...current, [to]: [...list, message].slice(-CHAT_LIMIT) };
      });
      return { ok: true, message };
    },
    [activeAccount],
  );

  const syncMessages = useCallback(
    async (friendUuid: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeAccount?.uuid) {
        return { ok: false, error: 'Add an account to read messages.' };
      }
      const myId = cleanUuid(activeAccount.uuid);
      const friendId = cleanUuid(friendUuid);
      try {
        const topic = await pairTopic(myId, friendId);
        const results = await Promise.allSettled(
          CHAT_RELAYS.map(async (relay) => {
            const response = await relayFetch(`${relay}/${topic}/json?poll=1&since=12h`, {
              headers: { Accept: 'application/x-ndjson' },
              cache: 'no-store',
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.text();
          }),
        );
        const incoming = new Map<string, ChatMessage>();
        let reachable = 0;
        for (const result of results) {
          if (result.status !== 'fulfilled') continue;
          reachable += 1;
          for (const line of result.value.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            let envelope: { event?: string; message?: string };
            try {
              envelope = JSON.parse(trimmed) as { event?: string; message?: string };
            } catch {
              continue;
            }
            if (envelope.event !== 'message' || typeof envelope.message !== 'string') continue;
            let parsed: Partial<ChatPayload>;
            try {
              parsed = JSON.parse(envelope.message) as Partial<ChatPayload>;
            } catch {
              continue;
            }
            if (
              parsed.v !== 1 ||
              typeof parsed.id !== 'string' ||
              typeof parsed.body !== 'string' ||
              typeof parsed.at !== 'string' ||
              typeof parsed.from !== 'string' ||
              typeof parsed.to !== 'string'
            ) {
              continue;
            }
            if (parsed.from !== friendId || parsed.to !== myId) continue;
            incoming.set(parsed.id, {
              id: parsed.id,
              from: parsed.from,
              fromName:
                typeof parsed.fromName === 'string' && parsed.fromName.trim()
                  ? parsed.fromName.trim().slice(0, 32)
                  : 'Friend',
              to: parsed.to,
              body: parsed.body.slice(0, 500),
              at: parsed.at,
            });
          }
        }
        if (!reachable) {
          return { ok: false, error: 'No chat relay could be reached.' };
        }
        if (incoming.size) {
          setChatMessages((current) => {
            const existing = current[friendId] ?? [];
            const known = new Set(existing.map((entry) => entry.id));
            const fresh = [...incoming.values()].filter((entry) => !known.has(entry.id));
            if (!fresh.length) return current;
            const merged = [...existing, ...fresh]
              .sort((a, b) => a.at.localeCompare(b.at))
              .slice(-CHAT_LIMIT);
            return { ...current, [friendId]: merged };
          });
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'The chat relay could not be reached.' };
      }
    },
    [activeAccount],
  );

  const markAllRead = useCallback(() => {
    setNotifications((current) => current.map((note) => ({ ...note, read: true })));
  }, []);

  const clearNotifications = useCallback(() => setNotifications([]), []);

  const unreadCount = notifications.filter((note) => !note.read).length;

  const value = useMemo<SocialContextValue>(
    () => ({
      friends,
      notifications,
      unreadCount,
      chatMessages,
      addFriend,
      removeFriend,
      toggleFavorite,
      sendMessage,
      syncMessages,
      pushNotification,
      markAllRead,
      clearNotifications,
    }),
    [
      friends,
      notifications,
      unreadCount,
      chatMessages,
      addFriend,
      removeFriend,
      toggleFavorite,
      sendMessage,
      syncMessages,
      pushNotification,
      markAllRead,
      clearNotifications,
    ],
  );

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial(): SocialContextValue {
  const context = useContext(SocialContext);
  if (!context) throw new Error('useSocial must be used inside SocialProvider');
  return context;
}
