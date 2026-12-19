import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  ExternalLink,
  FolderOpen,
  LoaderCircle,
  LogIn,
  LogOut,
  MessageSquare,
  Minus,
  Search,
  Send,
  Settings,
  Square,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { LogoMark } from './Logo';
import { SkinHead } from './SkinViewer';
import { isDesktop, openExternal, windowAction } from '../lib/bridge';
import { openGameFolder, openLauncherFolder } from '../lib/folders';
import { timeAgo } from '../lib/format';
import { useApp } from '../state/app';
import { useSocial, type Friend } from '../state/social';

type Panel = 'friends' | 'notifications' | 'account' | null;

const NAV = [
  { to: '/', label: 'Home', match: (path: string) => path === '/' },
  { to: '/play', label: 'Play', match: (path: string) => path.startsWith('/play') },
  { to: '/cosmetics', label: 'Cosmetics', match: (path: string) => path.startsWith('/cosmetics') },
  {
    to: '/skins',
    label: 'Skins',
    match: (path: string) => path.startsWith('/skins') || path.startsWith('/wardrobe'),
  },
  {
    to: '/mods',
    label: 'Mods',
    match: (path: string) =>
      path.startsWith('/browse') ||
      path.startsWith('/mods') ||
      path.startsWith('/modpacks') ||
      path.startsWith('/resource-packs') ||
      path.startsWith('/shaders') ||
      path.startsWith('/versions'),
  },
  { to: '/accounts', label: 'Accounts', match: (path: string) => path.startsWith('/accounts') },
  {
    to: '/settings',
    label: 'Settings',
    match: (path: string) =>
      path.startsWith('/settings') || path.startsWith('/hud') || path.startsWith('/about'),
  },
];

export function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { activeAccount, activeSkin, settings, updateSettings, signOut, notify } = useApp();
  const {
    friends,
    notifications,
    unreadCount,
    chatMessages,
    addFriend,
    removeFriend,
    toggleFavorite,
    sendMessage,
    syncMessages,
    markAllRead,
    clearNotifications,
  } = useSocial();

  const [panel, setPanel] = useState<Panel>(null);
  const [friendName, setFriendName] = useState('');
  const [friendBusy, setFriendBusy] = useState(false);
  const [friendError, setFriendError] = useState<string | null>(null);
  const [chatFriend, setChatFriend] = useState<Friend | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatOnline, setChatOnline] = useState<boolean | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  // On narrow windows the navigation scrolls horizontally: keep the active
  // section in view when the route changes.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('.oc-nav-link.on');
    active?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [location.pathname]);

  const myUuid = (activeAccount?.uuid ?? '').replace(/-/g, '').toLowerCase();
  const chatKey = chatFriend ? chatFriend.uuid.replace(/-/g, '').toLowerCase() : '';
  // History is stored per friend; keep only the pair for the active account so
  // two local accounts never see each other's conversation.
  const chatList = chatKey
    ? (chatMessages[chatKey] ?? []).filter(
        (message) =>
          (message.from === myUuid && message.to === chatKey) ||
          (message.from === chatKey && message.to === myUuid),
      )
    : [];

  useEffect(() => {
    setPanel(null);
  }, [location.pathname]);

  useEffect(() => {
    if (panel !== 'friends') {
      setChatFriend(null);
      setChatDraft('');
      setChatError(null);
      setChatOnline(null);
    }
  }, [panel]);

  // Poll the relays for new messages while a chat is open.
  useEffect(() => {
    if (!chatFriend) return;
    let cancelled = false;
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        const result = await syncMessages(chatFriend.uuid);
        if (cancelled) return;
        setChatOnline(result.ok);
      } finally {
        running = false;
      }
    };
    void run();
    const timer = window.setInterval(() => void run(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [chatFriend, syncMessages]);

  // Switching accounts must not keep a chat open for the previous identity.
  useEffect(() => {
    setChatFriend(null);
    setChatDraft('');
    setChatError(null);
    setChatOnline(null);
  }, [myUuid]);

  useEffect(() => {
    if (!panel) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setPanel(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [panel]);

  const togglePanel = (next: Exclude<Panel, null>) => {
    setPanel((current) => {
      if (current === next) return null;
      if (next === 'notifications') markAllRead();
      return next;
    });
  };

  const submitFriend = async () => {
    if (friendBusy || !friendName.trim()) return;
    setFriendBusy(true);
    setFriendError(null);
    const result = await addFriend(friendName);
    setFriendBusy(false);
    if (!result.ok) {
      setFriendError(result.error);
      return;
    }
    setFriendName('');
    notify('ok', `${result.friend.name} added`, 'Their Minecraft profile was loaded.');
  };

  const submitMessage = async () => {
    if (!chatFriend || chatBusy || !chatDraft.trim()) return;
    setChatBusy(true);
    setChatError(null);
    const result = await sendMessage(chatFriend.uuid, chatDraft);
    setChatBusy(false);
    if (!result.ok) {
      setChatError(result.error);
      return;
    }
    setChatDraft('');
    setChatOnline(true);
  };

  const handleGameFolder = async () => {
    const result = await openGameFolder(settings);
    if (result.ok) notify('ok', 'Game folder opened', result.path);
    else notify('warn', 'Game folder not opened', result.error);
    setPanel(null);
  };

  const handleLauncherFolder = async () => {
    const result = await openLauncherFolder();
    if (result.ok) notify('ok', 'Launcher folder opened');
    else notify('warn', 'Launcher folder not opened', result.error);
    setPanel(null);
  };

  return (
    <header className="oc-topbar" ref={rootRef}>
      <Link to="/" className="oc-brand" aria-label="FLX Client home">
        <span className="oc-brand-mark">
          <LogoMark size={28} />
        </span>
        <span className="oc-brand-text">
          FLX <b>CLIENT</b>
        </span>
      </Link>

      <nav className="oc-nav" aria-label="Main" ref={navRef}>
        {NAV.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            className={`oc-nav-link${item.match(location.pathname) ? ' on' : ''}`}
            aria-current={item.match(location.pathname) ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="oc-actions">
        <div className="oc-pop-anchor">
          <button
            type="button"
            className={`oc-icon-btn${panel === 'friends' ? ' on' : ''}`}
            aria-label="Friends"
            aria-expanded={panel === 'friends'}
            title="Friends"
            onClick={() => togglePanel('friends')}
          >
            <Users size={18} />
            <span className={`oc-dot${friends.length ? ' on' : ''}`} />
          </button>
          {panel === 'friends' ? (
            <div className="oc-pop oc-friends-pop" role="dialog" aria-label={chatFriend ? `Chat with ${chatFriend.name}` : 'Friends'}>
              <div className="oc-pop-head">
                <div className="row" style={{ gap: 8, minWidth: 0 }}>
                  {chatFriend ? (
                    <button
                      type="button"
                      className="oc-pop-close"
                      onClick={() => {
                        setChatFriend(null);
                        setChatDraft('');
                        setChatError(null);
                        setChatOnline(null);
                      }}
                      aria-label="Back to friends"
                    >
                      <ArrowLeft size={15} />
                    </button>
                  ) : null}
                  <div style={{ minWidth: 0 }}>
                    <strong>{chatFriend ? chatFriend.name : 'Friends'}</strong>
                    <span>
                      {chatFriend
                        ? chatOnline === false
                          ? 'Relay unreachable · retrying'
                          : chatOnline
                            ? 'Connected'
                            : 'Connecting…'
                        : friends.length
                          ? `${friends.length} added`
                          : 'Add a Minecraft player'}
                    </span>
                  </div>
                </div>
                <button type="button" className="oc-pop-close" onClick={() => setPanel(null)} aria-label="Close friends">
                  <X size={15} />
                </button>
              </div>
              {chatFriend ? (
                <>
                  <div className="oc-chat-list" aria-live="polite">
                    {chatList.length === 0 ? (
                      <div className="oc-chat-empty">
                        No messages yet. Say hi to {chatFriend.name}.
                      </div>
                    ) : (
                      chatList.map((message) => {
                        const mine = message.from === myUuid;
                        return (
                          <div key={message.id} className={`oc-chat-bubble${mine ? ' mine' : ''}`}>
                            <p>{message.body}</p>
                            <time title={new Date(message.at).toLocaleString()}>{timeAgo(message.at)}</time>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <form
                    className="oc-chat-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submitMessage();
                    }}
                  >
                    <input
                      value={chatDraft}
                      onChange={(event) => {
                        setChatDraft(event.target.value);
                        setChatError(null);
                      }}
                      placeholder={`Message ${chatFriend.name}`}
                      aria-label={`Message ${chatFriend.name}`}
                      maxLength={500}
                      spellCheck={false}
                    />
                    <button
                      type="submit"
                      className="oc-blue-btn sm"
                      disabled={chatBusy || !chatDraft.trim()}
                    >
                      {chatBusy ? <LoaderCircle size={13} className="spin" /> : <Send size={13} />}
                      Send
                    </button>
                  </form>
                  {chatError ? <p className="oc-form-error">{chatError}</p> : null}
                  <p className="oc-chat-note">
                    Messages go through public ntfy relays with fallback. Both players need this FLX build or newer.
                  </p>
                </>
              ) : (
                <>
                  <form
                    className="oc-friend-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submitFriend();
                    }}
                  >
                    <div className="oc-friend-input">
                      <Search size={14} />
                      <input
                        value={friendName}
                        onChange={(event) => {
                          setFriendName(event.target.value);
                          setFriendError(null);
                        }}
                        placeholder="Minecraft username"
                        aria-label="Minecraft username"
                        spellCheck={false}
                      />
                    </div>
                    <button type="submit" className="oc-blue-btn sm" disabled={friendBusy || !friendName.trim()}>
                      {friendBusy ? '…' : <UserPlus size={14} />}
                      {friendBusy ? 'Adding' : 'Add'}
                    </button>
                  </form>
                  {friendError ? <p className="oc-form-error">{friendError}</p> : null}
                  <div className="oc-friend-list">
                    {friends.length === 0 ? (
                      <div className="oc-pop-empty">
                        <Users size={22} />
                        <strong>No friends yet</strong>
                        <span>Type a real Minecraft username. FLX loads the player's public profile and skin.</span>
                      </div>
                    ) : (
                      friends.map((friend) => (
                        <div key={friend.id} className="oc-friend-row">
                          <span className="oc-friend-avatar">
                            {friend.headUrl ? (
                              <img src={friend.headUrl} alt="" loading="lazy" />
                            ) : (
                              friend.name.slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <span className="oc-friend-info">
                            <strong>{friend.name}</strong>
                            <small>Java profile · added {timeAgo(friend.addedAt)}</small>
                          </span>
                          <button
                            type="button"
                            className="oc-mini-btn"
                            onClick={() => {
                              setChatFriend(friend);
                              setChatDraft('');
                              setChatError(null);
                              setChatOnline(null);
                            }}
                            aria-label={`Message ${friend.name}`}
                            title="Message"
                          >
                            <MessageSquare size={13} />
                          </button>
                          <button
                            type="button"
                            className={`oc-mini-btn${friend.favorite ? ' fav' : ''}`}
                            onClick={() => toggleFavorite(friend.id)}
                            aria-label={friend.favorite ? `Unstar ${friend.name}` : `Star ${friend.name}`}
                            title="Favourite"
                          >
                            <Star size={13} fill={friend.favorite ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            className="oc-mini-btn"
                            onClick={() => void openExternal(`https://namemc.com/profile/${friend.uuid}`)}
                            aria-label={`Open ${friend.name} on NameMC`}
                            title="Open profile on NameMC"
                          >
                            <ExternalLink size={13} />
                          </button>
                          <button
                            type="button"
                            className="oc-mini-btn danger"
                            onClick={() => removeFriend(friend.id)}
                            aria-label={`Remove ${friend.name}`}
                            title="Remove friend"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>

        <div className="oc-pop-anchor">
          <button
            type="button"
            className={`oc-icon-btn${panel === 'notifications' ? ' on' : ''}`}
            aria-label="Notifications"
            aria-expanded={panel === 'notifications'}
            title="Notifications"
            onClick={() => togglePanel('notifications')}
          >
            <Bell size={18} />
            {unreadCount > 0 ? <span className="oc-badge">{unreadCount > 9 ? '9+' : unreadCount}</span> : null}
          </button>
          {panel === 'notifications' ? (
            <div className="oc-pop oc-notes-pop" role="dialog" aria-label="Notifications">
              <div className="oc-pop-head">
                <div>
                  <strong>Notifications</strong>
                  <span>{notifications.length ? `${notifications.length} recent` : 'Nothing new'}</span>
                </div>
                <button type="button" className="oc-pop-close" onClick={() => setPanel(null)} aria-label="Close notifications">
                  <X size={15} />
                </button>
              </div>
              <div className="oc-note-list">
                {notifications.length === 0 ? (
                  <div className="oc-pop-empty">
                    <Bell size={22} />
                    <strong>All caught up</strong>
                    <span>Account changes, friend updates and launcher events appear here.</span>
                  </div>
                ) : (
                  notifications.map((note) => (
                    <div key={note.id} className={`oc-note-row ${note.tone}`}>
                      <span className="oc-note-icon">
                        {note.tone === 'ok' ? <Check size={14} /> : note.tone === 'warn' ? <X size={14} /> : <Bell size={14} />}
                      </span>
                      <span className="oc-note-copy">
                        <strong>{note.title}</strong>
                        <span>{note.body}</span>
                      </span>
                      <time>{timeAgo(note.at)}</time>
                    </div>
                  ))
                )}
              </div>
              <div className="oc-pop-foot">
                <button
                  type="button"
                  className="oc-pop-clear"
                  onClick={clearNotifications}
                  disabled={!notifications.length}
                >
                  <Trash2 size={13} /> Clear all
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="oc-pop-anchor">
          <button
            type="button"
            className={`oc-account-btn${panel === 'account' ? ' on' : ''}`}
            aria-label="Account menu"
            aria-expanded={panel === 'account'}
            onClick={() => togglePanel('account')}
          >
            <span className="oc-account-avatar">
              {activeSkin ? (
                <SkinHead skinUrl={activeSkin.dataUrl} size={36} alt="" />
              ) : activeAccount ? (
                activeAccount.name.slice(0, 1).toUpperCase()
              ) : (
                <Users size={15} />
              )}
            </span>
            <span className="oc-account-status" aria-hidden="true" />
          </button>
          {panel === 'account' ? (
            <div className="oc-pop oc-account-pop" role="dialog" aria-label="Account menu">
              <div className="oc-account-head">
                <span className="oc-account-avatar lg">
                  {activeSkin ? (
                    <SkinHead skinUrl={activeSkin.dataUrl} size={44} alt="" />
                  ) : activeAccount ? (
                    activeAccount.name.slice(0, 1).toUpperCase()
                  ) : (
                    <Users size={17} />
                  )}
                </span>
                <span className="oc-account-copy">
                  <strong>{activeAccount?.name ?? 'Not signed in'}</strong>
                  <small>
                    {activeAccount
                      ? activeAccount.kind === 'microsoft'
                        ? 'Microsoft account'
                        : 'Offline account'
                      : 'Add an account to play'}
                  </small>
                </span>
                <Link to="/accounts" className="oc-switch-link" onClick={() => setPanel(null)}>
                  Switch <ArrowRight size={13} />
                </Link>
              </div>

              <div className="oc-menu-list">
                <Link to="/installs" className="oc-menu-row" onClick={() => setPanel(null)}>
                  <BarChart3 size={16} /> Installs &amp; stats <ArrowRight size={14} />
                </Link>
                <Link to="/settings" className="oc-menu-row" onClick={() => setPanel(null)}>
                  <Settings size={16} /> Settings <ArrowRight size={14} />
                </Link>
              </div>

              <div className="oc-quick-label">Quick settings</div>
              <div className="oc-quick-grid">
                <button
                  type="button"
                  className={`oc-quick-tile${settings.animations ? ' on' : ''}`}
                  onClick={() => updateSettings({ animations: !settings.animations })}
                  aria-pressed={settings.animations}
                >
                  <span className="oc-quick-ico">✦</span>
                  <span>
                    <strong>Animations</strong>
                    <small>{settings.animations ? 'On' : 'Off'}</small>
                  </span>
                </button>
                <button type="button" className="oc-quick-tile" onClick={() => void handleGameFolder()}>
                  <span className="oc-quick-ico">
                    <FolderOpen size={16} />
                  </span>
                  <span>
                    <strong>Game folder</strong>
                    <small>Open</small>
                  </span>
                </button>
              </div>

              <div className="oc-menu-foot">
                <button type="button" className="oc-foot-btn" onClick={() => void handleLauncherFolder()}>
                  <FolderOpen size={15} /> Open launcher folder
                </button>
                {activeAccount ? (
                  <button
                    type="button"
                    className="oc-foot-btn"
                    onClick={() => {
                      signOut();
                      setPanel(null);
                      notify('info', 'Signed out', 'Your account stays saved on this PC.');
                    }}
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                ) : (
                  <button
                    type="button"
                    className="oc-foot-btn accent"
                    onClick={() => {
                      setPanel(null);
                      navigate('/accounts');
                    }}
                  >
                    <LogIn size={15} /> Sign in
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {isDesktop ? (
          <div className="oc-win">
            <button type="button" className="oc-win-btn" onClick={() => windowAction('minimize')} aria-label="Minimise window">
              <Minus size={15} />
            </button>
            <button type="button" className="oc-win-btn" onClick={() => windowAction('maximize')} aria-label="Toggle maximise">
              <Square size={12} />
            </button>
            <button type="button" className="oc-win-btn close" onClick={() => windowAction('close')} aria-label="Close window">
              <X size={16} />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
