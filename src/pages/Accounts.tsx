import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  LogIn,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { SkinHead } from '../components/SkinViewer';
import { Badge, Card, CardHead, Empty, PageHeader, useCopy } from '../components/ui';
import {
  beginAuth0SignIn,
  beginMicrosoftSignIn,
  isDesktop,
  openExternal,
  persistToken,
  pollMicrosoftSignIn,
  readAuth0Session,
  signOutAuth0,
  type Auth0User,
  type DeviceCodePoll,
  type DeviceCodeStart,
} from '../lib/bridge';
import { formatDate, timeAgo, uid } from '../lib/format';
import { offlineUuid } from '../lib/md5';
import type { Account } from '../core/types';
import { useApp } from '../state/app';

const APP_REVIEW_URL = 'https://aka.ms/mce-reviewappid';
const APP_CLIENT_ID = '595e9c4d-d76e-41d9-a1f2-992774e9d2bb';

function needsMojangReview(message: string | null): boolean {
  return Boolean(message && /mce-reviewappid|not approved this app|Invalid app registration/i.test(message));
}

export default function Accounts() {
  const {
    state,
    activeAccount,
    addAccount,
    removeAccount,
    setActiveAccount,
    notify,
  } = useApp();
  const accounts = state.accounts;
  const skins = state.skins;

  const [offlineName, setOfflineName] = useState('');
  const [device, setDevice] = useState<DeviceCodeStart | null>(null);
  const [authState, setAuthState] = useState<'idle' | 'starting' | 'waiting' | 'error'>('idle');
  const [authError, setAuthError] = useState<string | null>(null);
  const [copy, copied] = useCopy();

  const [auth0User, setAuth0User] = useState<Auth0User | null>(null);
  const [auth0Busy, setAuth0Busy] = useState(false);
  const [auth0Error, setAuth0Error] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    void readAuth0Session().then((session) => {
      if (cancelled) return;
      setAuth0User(session.loggedIn ? session.user : null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const skinFor = (account: Account) =>
    skins.find((skin) => skin.id === account.skinId)?.dataUrl ?? null;

  const validName = /^[A-Za-z0-9_]{3,16}$/.test(offlineName);
  const derivedUuid = validName ? offlineUuid(offlineName) : '';

  const startSignIn = async () => {
    setAuthState('starting');
    setAuthError(null);
    const result = await beginMicrosoftSignIn();
    if (!result.ok) {
      setAuthState('error');
      setAuthError(result.error);
      return;
    }
    setDevice(result.start);
    setAuthState('waiting');
  };

  // Open the Microsoft approval page as soon as a code is ready.
  useEffect(() => {
    if (!device) return;
    void openExternal(device.verificationUri);
  }, [device]);

  useEffect(() => {
    if (!device) return;
    let cancelled = false;
    let timer = 0;
    const deadline = Date.now() + device.expiresIn * 1000;

    const poll = async () => {
      if (cancelled) return;
      if (Date.now() > deadline) {
        setAuthState('error');
        setAuthError('That code expired before it was used. Start the sign-in again.');
        setDevice(null);
        return;
      }
      let result: DeviceCodePoll;
      try {
        result = await pollMicrosoftSignIn(device.deviceCode, device.intervalSeconds);
      } catch {
        if (cancelled) return;
        // A network blip must not end the flow: keep polling until the code expires.
        timer = window.setTimeout(poll, Math.max(3, device.intervalSeconds) * 1000);
        return;
      }
      if (cancelled) return;
      if (result.state === 'pending') {
        timer = window.setTimeout(poll, Math.max(3, device.intervalSeconds) * 1000);
        return;
      }
      if (result.state === 'error') {
        setAuthState('error');
        setAuthError(result.message);
        return;
      }

      const account: Account = {
        id: uid('acc'),
        kind: 'microsoft',
        name: result.name,
        uuid: result.uuid,
        addedAt: new Date().toISOString(),
        lastUsedAt: null,
        skinId: null,
      };
      addAccount(account);
      await persistToken(account.id, {
        accessToken: result.accessToken,
        expiresAt: result.expiresAt,
        refreshToken: result.refreshToken,
      });
      setAuthState('idle');
      setDevice(null);
      notify(
        'ok',
        `${result.name} signed in`,
        'The OAuth token is stored encrypted by the Windows host, never in plain text.',
      );
    };

    timer = window.setTimeout(poll, Math.max(3, device.intervalSeconds) * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addAccount, device, notify]);

  return (
    <>
      <PageHeader
        kicker="Identity"
        title="Accounts"
        sub="Official Microsoft sign-in for licensed play, plus offline profiles for local testing. Tokens never leave the machine and are never stored in plain text."
        actions={
          <span className="status-pill">
            <span className="dot" />
            {`${accounts.length} account${accounts.length === 1 ? '' : 's'}`}
          </span>
        }
      />

      <div
        className="grid"
        style={{ gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', alignItems: 'start' }}
      >
        <div className="stack">
          <Card>
            <CardHead
              title={
                <>
                  <ShieldCheck size={15} style={{ color: 'var(--violet-2)' }} /> FLX account (Auth0)
                </>
              }
              sub="Identity layer for the launcher. Separate from Minecraft accounts."
              right={
                auth0User ? <Badge tone="ok">Signed in</Badge> : <Badge>Auth0</Badge>
              }
            />
            <div className="card-body">
              {!isDesktop ? (
                <p className="small" style={{ color: 'var(--muted)', lineHeight: 1.65 }}>
                  Auth0 sign-in runs in the FLERIX Windows host. Open the desktop app to use it.
                </p>
              ) : auth0User ? (
                <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  {auth0User.picture ? (
                    <img
                      src={auth0User.picture}
                      alt=""
                      style={{ width: 40, height: 40, borderRadius: 12, objectFit: 'cover' }}
                    />
                  ) : (
                    <div className="avatar" style={{ width: 40, height: 40 }}>
                      {(auth0User.name ?? auth0User.email ?? '?').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="grow">
                    <strong className="small">{auth0User.name ?? auth0User.nickname ?? 'FLX user'}</strong>
                    {auth0User.email ? (
                      <div className="tiny dim mono" style={{ marginTop: 2 }}>
                        {auth0User.email}
                      </div>
                    ) : null}
                    <div className="tiny dim mono" style={{ marginTop: 2 }}>
                      {auth0User.sub}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={async () => {
                      setAuth0Busy(true);
                      await signOutAuth0();
                      setAuth0User(null);
                      setAuth0Busy(false);
                      notify('info', 'Signed out', 'The FLX account session was cleared.');
                    }}
                    disabled={auth0Busy}
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <div>
                  <p className="small" style={{ color: 'var(--muted)', lineHeight: 1.65 }}>
                    Sign in with Auth0 using a secure browser flow (PKCE). This is the FLX identity
                    layer; it does not replace Microsoft sign-in for Minecraft.
                  </p>
                  <button
                    type="button"
                    className="btn primary"
                    style={{ marginTop: 14 }}
                    disabled={auth0Busy}
                    onClick={async () => {
                      setAuth0Busy(true);
                      setAuth0Error(null);
                      const result = await beginAuth0SignIn();
                      setAuth0Busy(false);
                      if (!result.ok) {
                        setAuth0Error(result.error);
                        return;
                      }
                      setAuth0User(result.user);
                      notify('ok', 'Signed in', 'The FLX account session is stored encrypted.');
                    }}
                  >
                    <LogIn size={14} /> {auth0Busy ? 'Signing in…' : 'Sign in with Auth0'}
                  </button>
                  {auth0Error ? (
                    <p className="tiny" style={{ color: 'var(--bad)', marginTop: 10, lineHeight: 1.6 }}>
                      {auth0Error}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHead
              title={
                <>
                  <LogIn size={15} style={{ color: 'var(--violet-2)' }} /> Microsoft account
                </>
              }
              sub="Device-code OAuth, handled by the Windows host"
              right={
                activeAccount?.kind === 'microsoft' ? (
                  <Badge tone="ok">Signed in</Badge>
                ) : (
                  <Badge>Official</Badge>
                )
              }
            />
            <div className="card-body">
              {!isDesktop ? (
                <div>
                  <p className="small" style={{ color: 'var(--muted)', lineHeight: 1.65 }}>
                    Microsoft sign-in posts to <span className="mono">login.microsoftonline.com</span>{' '}
                    from the main process, so it runs in the FLERIX Windows host rather than in this
                    browser panel. FLERIX uses the consumers tenant because Minecraft accounts are
                    personal Microsoft accounts; the device code is approved on the account that owns
                    Minecraft: Java Edition.
                  </p>
                  <p className="tiny dim" style={{ marginTop: 8, lineHeight: 1.6 }}>
                    The flow itself is implemented: you receive a short code, approve it on
                    microsoft.com, and the host stores the resulting OAuth token with Windows DPAPI.
                  </p>
                  <div className="row" style={{ gap: 8, marginTop: 12 }}>
                    <Badge tone="violet">device code</Badge>
                    <Badge>Xbox Live auth</Badge>
                    <Badge>encrypted storage</Badge>
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    style={{ marginTop: 14 }}
                    disabled
                    title="Microsoft sign-in runs in the Windows desktop app"
                  >
                    <LogIn size={14} /> Sign in with Microsoft
                  </button>
                  <p className="tiny dim" style={{ marginTop: 8 }}>
                    Available in the Windows desktop app.
                  </p>
                </div>
              ) : device ? (
                <div>
                  <p className="small" style={{ color: 'var(--muted)' }}>
                    Open the link, then enter this code to approve FLERIX.
                  </p>
                  <div
                    className="row"
                    style={{ gap: 10, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}
                  >
                    <span
                      className="mono"
                      style={{
                        fontSize: 26,
                        letterSpacing: '0.22em',
                        padding: '8px 14px',
                        borderRadius: 12,
                        border: '1px solid rgba(242,230,201,0.35)',
                        background: 'rgba(232,214,171,0.12)',
                        color: '#fff',
                      }}
                    >
                      {device.userCode}
                    </span>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => copy(device.userCode)}
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? 'Copied' : 'Copy code'}
                    </button>
                  </div>
                  <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn subtle sm"
                      onClick={() => void openExternal(device.verificationUri)}
                    >
                      <ArrowUpRight size={12} /> Open {device.verificationUri.replace('https://', '')}
                    </button>
                    <span className="tiny dim">
                      {authState === 'waiting'
                        ? 'Waiting for approval…'
                        : authState === 'error'
                          ? 'Sign-in failed'
                          : 'Ready'}
                    </span>
                    <span className="grow" />
                    {authState === 'error' ? (
                      <button
                        type="button"
                        className="btn subtle sm"
                        onClick={() => {
                          setDevice(null);
                          setAuthState('idle');
                          setAuthError(null);
                          void startSignIn();
                        }}
                      >
                        Try again
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => {
                        setDevice(null);
                        setAuthState('idle');
                      }}
                    >
                      <X size={12} /> Cancel
                    </button>
                  </div>
                  {authState === 'error' && authError ? (
                    <>
                      <p className="tiny" style={{ color: 'var(--bad)', marginTop: 10, lineHeight: 1.6 }}>
                        {authError}
                      </p>
                      {needsMojangReview(authError) ? (
                        <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
                          <button
                            type="button"
                            className="btn primary sm"
                            onClick={() => void openExternal(APP_REVIEW_URL)}
                          >
                            <ShieldCheck size={12} /> Open Mojang review form
                          </button>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => copy(APP_CLIENT_ID)}
                          >
                            {copied ? <Check size={12} /> : <Copy size={12} />}
                            {copied ? 'Copied' : 'Copy app ID'}
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : (
                <div>
                  <p className="small" style={{ color: 'var(--muted)', lineHeight: 1.6 }}>
                    Sign in with the Microsoft account that owns Minecraft: Java Edition. FLERIX
                    requests only the Xbox Live scope needed to launch the game.
                  </p>
                  <button
                    type="button"
                    className="btn primary"
                    style={{ marginTop: 14 }}
                    onClick={() => void startSignIn()}
                    disabled={authState === 'starting'}
                  >
                    <LogIn size={14} /> {authState === 'starting' ? 'Starting…' : 'Sign in with Microsoft'}
                  </button>
                  {authError ? (
                    <>
                      <p className="tiny" style={{ color: 'var(--bad)', marginTop: 10 }}>
                        {authError}
                      </p>
                      {needsMojangReview(authError) ? (
                        <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
                          <button
                            type="button"
                            className="btn primary sm"
                            onClick={() => void openExternal(APP_REVIEW_URL)}
                          >
                            <ShieldCheck size={12} /> Open Mojang review form
                          </button>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => copy(APP_CLIENT_ID)}
                          >
                            {copied ? <Check size={12} /> : <Copy size={12} />}
                            {copied ? 'Copied' : 'Copy app ID'}
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHead title="Offline account" sub="Derives the same UUID Minecraft uses offline" />
            <div className="card-body">
              <div className="field">
                <label className="field-label" htmlFor="offline-name">
                  Player name
                </label>
                <input
                  id="offline-name"
                  className="input mono"
                  placeholder="3–16 letters, numbers or underscores"
                  value={offlineName}
                  onChange={(event) => setOfflineName(event.target.value.trim())}
                  maxLength={16}
                  spellCheck={false}
                />
                <span className="field-hint">
                  {validName
                    ? `UUID ${derivedUuid}`
                    : offlineName
                      ? 'Names must be 3–16 characters: letters, numbers and underscores.'
                      : 'Offline mode is for local testing and single-player only.'}
                </span>
              </div>
              <button
                type="button"
                className="btn subtle"
                style={{ marginTop: 12 }}
                disabled={!validName}
                onClick={() => {
                  if (!validName) return;
                  const account: Account = {
                    id: uid('acc'),
                    kind: 'offline',
                    name: offlineName,
                    uuid: offlineUuid(offlineName),
                    addedAt: new Date().toISOString(),
                    lastUsedAt: null,
                    skinId: null,
                  };
                  addAccount(account);
                  setOfflineName('');
                  notify('ok', `${account.name} added`, `Offline UUID ${account.uuid}`);
                }}
              >
                <UserRound size={14} /> Add offline account
              </button>
            </div>
          </Card>

          <Card>
            <CardHead title="Account list" sub={`${accounts.length} available`} />
            <div className="card-body">
              {accounts.length === 0 ? (
                <Empty icon={<UserRound size={18} />} title="No accounts">
                  Add an offline profile or sign in with Microsoft.
                </Empty>
              ) : (
                <div className="list">
                  {accounts.map((account) => (
                    <div key={account.id} className="list-row">
                      <div className="avatar" style={{ width: 34, height: 34 }}>
                        {skinFor(account) ? (
                          <SkinHead skinUrl={skinFor(account)} size={34} alt="" />
                        ) : (
                          account.name.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="row-main">
                        <strong>
                          {account.name}
                          {account.id === activeAccount?.id ? (
                            <span style={{ marginLeft: 8 }}>
                              <Badge tone="violet">Active</Badge>
                            </span>
                          ) : null}
                        </strong>
                        <span className="mono" style={{ fontSize: 10.5 }}>
                          {account.uuid}
                        </span>
                      </div>
                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        <Badge tone={account.kind === 'microsoft' ? 'ice' : undefined}>
                          {account.kind}
                        </Badge>
                        <span className="tiny dim" title={formatDate(account.addedAt)}>
                          {account.lastUsedAt ? timeAgo(account.lastUsedAt) : 'new'}
                        </span>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setActiveAccount(account.id);
                            notify('ok', `${account.name} selected`, 'The next launch uses this account.');
                          }}
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          aria-label={`Log out ${account.name}`}
                          title="Log out and delete this account's encrypted token from this PC"
                          onClick={() => {
                            removeAccount(account.id);
                            notify(
                              'info',
                              `${account.name} logged out`,
                              'The account and its encrypted token were removed from this PC.',
                            );
                          }}
                        >
                          {account.id === activeAccount?.id ? 'Log out' : <X size={12} />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        <div className="stack">
          <Card className="pad">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <div className="tile-icon">
                <ShieldCheck size={15} />
              </div>
              <div className="grow">
                <strong className="small">How tokens are kept</strong>
                <p className="tiny dim" style={{ marginTop: 5, lineHeight: 1.65 }}>
                  Microsoft tokens are handed to the Windows host and encrypted with Electron's
                  safeStorage, which is backed by DPAPI on Windows. The launcher never writes a
                  password, and no password is ever stored in plain text. Logging out removes the
                  account record and deletes its sealed token from this PC.
                </p>
              </div>
            </div>
          </Card>

          <Card className="pad">
            <strong className="small">Multiple accounts</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.65 }}>
              Keep one licensed Microsoft account for online play and any number of offline profiles
              for testing mods or recording sessions. Switching updates the sidebar immediately.
            </p>
          </Card>

          <Card className="pad">
            <strong className="small">Skin per account</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.65 }}>
              The skin chosen on the Skins page is attached to each account. For a Microsoft
              account, Apply skin uploads it to your Minecraft profile on Mojang. For offline
              accounts it replaces the default player textures locally at launch.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
