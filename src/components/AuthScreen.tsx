import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, LoaderCircle, Minus, Square, X } from 'lucide-react';
import { LogoMark } from './Logo';
import {
  beginMicrosoftSignIn,
  isDesktop,
  openExternal,
  persistToken,
  pollMicrosoftSignIn,
  windowAction,
  type DeviceCodePoll,
  type DeviceCodeStart,
} from '../lib/bridge';
import { artForVersion } from '../core/versionArt';
import { uid } from '../lib/format';
import { offlineUuid } from '../lib/md5';
import type { Account } from '../core/types';
import { useApp } from '../state/app';

function MicrosoftLogo() {
  return (
    <svg width="17" height="17" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

interface Creating {
  title: string;
  subtitle: string;
  done: string;
}

/** Full-window account screen: Microsoft sign-in, offline profile, creating animation. */
export function AuthScreen({
  onBack,
  onComplete,
}: {
  onBack: () => void;
  onComplete: (label: string) => void;
}) {
  const { state, settings, activeAccount, addAccount, setActiveAccount } = useApp();
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [offlineName, setOfflineName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => activeAccount?.id ?? state.accounts[0]?.id ?? null,
  );
  const [device, setDevice] = useState<DeviceCodeStart | null>(null);
  const [authState, setAuthState] = useState<'idle' | 'starting' | 'waiting' | 'error'>('idle');
  const [authError, setAuthError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState<Creating | null>(null);
  const [progress, setProgress] = useState(0);
  const finishedRef = useRef(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const copyTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const beginCreating = (next: Creating) => {
    setError(null);
    setDevice(null);
    setAuthState('idle');
    setAuthError(null);
    setProgress(0);
    setCreating(next);
  };

  // Creating animation: the green bar fills, then setup opens your Home page.
  useEffect(() => {
    if (!creating) return;
    const duration = 2200;
    const started = performance.now();
    let endTimer = 0;
    const timer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(Math.round(eased * 100));
      if (t >= 1) {
        window.clearInterval(timer);
        endTimer = window.setTimeout(() => {
          if (finishedRef.current) return;
          finishedRef.current = true;
          completeRef.current(creating.done);
        }, 420);
      }
    }, 40);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(endTimer);
    };
  }, [creating]);

  // Open the Microsoft approval page as soon as a device code exists.
  useEffect(() => {
    if (device) void openExternal(device.verificationUri);
  }, [device]);

  // Poll the official Microsoft device-code flow.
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
        if (!cancelled) {
          timer = window.setTimeout(poll, Math.max(3, device.intervalSeconds) * 1000);
        }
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
        lastUsedAt: new Date().toISOString(),
        skinId: state.skins[0]?.id ?? null,
      };
      addAccount(account);
      await persistToken(account.id, {
        accessToken: result.accessToken,
        expiresAt: result.expiresAt,
        refreshToken: result.refreshToken,
      });
      if (cancelled) return;
      beginCreating({
        title: 'SIGNING IN…',
        subtitle: 'Setting up your Minecraft account...',
        done: `${result.name} · Microsoft`,
      });
    };

    timer = window.setTimeout(poll, Math.max(3, device.intervalSeconds) * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [device, addAccount, state.skins]);

  const startMicrosoft = async () => {
    setError(null);
    setAuthError(null);
    setDevice(null);
    if (!isDesktop) {
      setAuthState('error');
      setAuthError(
        'Microsoft sign-in runs in the Windows desktop app. In this browser preview, create an offline profile.',
      );
      return;
    }
    setAuthState('starting');
    const result = await beginMicrosoftSignIn();
    if (!result.ok) {
      setAuthState('error');
      setAuthError(result.error);
      return;
    }
    setDevice(result.start);
    setAuthState('waiting');
  };

  const createOffline = () => {
    const name = offlineName.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
      setError('Use 3–16 letters, numbers or underscores.');
      return;
    }
    const existing = state.accounts.find(
      (account) => account.kind === 'offline' && account.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      setActiveAccount(existing.id);
    } else {
      addAccount({
        id: uid('acc'),
        kind: 'offline',
        name,
        uuid: offlineUuid(name),
        addedAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString(),
        skinId: state.skins[0]?.id ?? null,
      });
    }
    beginCreating({
      title: 'CREATING ACCOUNT…',
      subtitle: 'Setting up your offline profile...',
      done: `${name} · Offline`,
    });
  };

  const signInExisting = () => {
    const selected =
      state.accounts.find((account) => account.id === selectedId) ?? state.accounts[0];
    if (!selected) {
      setMode('create');
      setError('No saved account yet. Create one with a username.');
      return;
    }
    setActiveAccount(selected.id);
    beginCreating({
      title: 'SIGNING IN…',
      subtitle:
        selected.kind === 'microsoft'
          ? 'Setting up your Minecraft account...'
          : 'Loading your offline profile...',
      done: `${selected.name} · ${selected.kind === 'microsoft' ? 'Microsoft' : 'Offline'}`,
    });
  };

  const copyCode = () => {
    if (!device) return;
    void navigator.clipboard?.writeText(device.userCode).catch(() => undefined);
    setCopied(true);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const switchMode = () => {
    setError(null);
    setAuthError(null);
    setMode((current) => (current === 'create' ? 'signin' : 'create'));
  };

  return (
    <div className={`oc-auth${creating ? ' is-creating' : ''}`}>
      <div
        className="oc-auth-backdrop"
        aria-hidden="true"
        style={{ backgroundImage: `url(${artForVersion(settings.selectedVersionId)})` }}
      />
      <div className="oc-auth-shade" aria-hidden="true" />

      {!creating ? (
        <header className="oc-auth-top">
          <button
            type="button"
            className="oc-auth-back"
            onClick={onBack}
            aria-label="Back to game folder"
          >
            <ArrowLeft size={15} /> Back
          </button>
          {isDesktop ? (
            <div className="oc-auth-win">
              <button type="button" onClick={() => windowAction('minimize')} aria-label="Minimize">
                <Minus size={15} />
              </button>
              <button type="button" onClick={() => windowAction('maximize')} aria-label="Maximize">
                <Square size={13} />
              </button>
              <button
                type="button"
                className="close"
                onClick={() => windowAction('close')}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
          ) : null}
        </header>
      ) : null}

      <main className="oc-auth-main">
        {creating ? (
          <section className="oc-auth-card oc-auth-creating" aria-live="polite">
            <span className="oc-auth-logo">
              <LogoMark size={46} />
            </span>
            <h1>{creating.title}</h1>
            <p>{creating.subtitle}</p>
            <div
              className="oc-auth-progress"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i style={{ width: `${Math.max(3, progress)}%` }} />
            </div>
          </section>
        ) : (
          <section className="oc-auth-card">
            <span className="oc-auth-logo">
              <LogoMark size={52} />
            </span>
            <h1 className="oc-auth-title">FLX CLIENT</h1>
            <p className="oc-auth-sub">Sign in to continue</p>

            <button
              type="button"
              className="oc-auth-ms"
              onClick={() => void startMicrosoft()}
              disabled={authState === 'starting' || authState === 'waiting'}
            >
              {authState === 'starting' ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <MicrosoftLogo />
              )}
              Continue with Microsoft
            </button>

            {authError ? (
              <p className="oc-auth-error" role="alert">
                {authError}
              </p>
            ) : null}

            {device ? (
              <div className="oc-auth-device">
                <p className="oc-auth-device-note">
                  Open <span className="mono">{device.verificationUri.replace('https://', '')}</span>{' '}
                  and enter:
                </p>
                <div className="oc-auth-code-row">
                  <span className="oc-auth-code">{device.userCode}</span>
                  <button type="button" className="oc-auth-mini" onClick={copyCode}>
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="oc-auth-device-row">
                  <span className="oc-auth-waiting">
                    <LoaderCircle size={13} className="spin" /> Waiting for approval…
                  </span>
                  <button
                    type="button"
                    className="oc-auth-mini"
                    onClick={() => void openExternal(device.verificationUri)}
                  >
                    Open page
                  </button>
                  <button
                    type="button"
                    className="oc-auth-mini"
                    onClick={() => {
                      setDevice(null);
                      setAuthState('idle');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="oc-auth-divider">
                  <span>OR PLAY OFFLINE</span>
                </div>

                {mode === 'create' ? (
                  <form
                    className="oc-auth-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      createOffline();
                    }}
                  >
                    <input
                      className="oc-auth-input"
                      placeholder="Username"
                      aria-label="Username"
                      value={offlineName}
                      onChange={(event) => {
                        setOfflineName(event.target.value.trim());
                        setError(null);
                      }}
                      maxLength={16}
                      spellCheck={false}
                      autoComplete="off"
                    />
                    {error ? (
                      <p className="oc-auth-error" role="alert">
                        {error}
                      </p>
                    ) : null}
                    <button type="submit" className="oc-auth-submit">
                      Create Account
                    </button>
                  </form>
                ) : (
                  <div className="oc-auth-form">
                    <div className="oc-auth-accounts" role="radiogroup" aria-label="Saved accounts">
                      {state.accounts.map((account) => {
                        const on = account.id === (selectedId ?? state.accounts[0]?.id);
                        return (
                          <button
                            key={account.id}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className={`oc-auth-account${on ? ' on' : ''}`}
                            onClick={() => setSelectedId(account.id)}
                          >
                            <span className="oc-auth-account-ava">
                              {account.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="oc-auth-account-copy">
                              <strong>{account.name}</strong>
                              <small>
                                {account.kind === 'microsoft'
                                  ? 'Microsoft account'
                                  : 'Offline profile'}
                              </small>
                            </span>
                            {on ? <Check size={14} /> : null}
                          </button>
                        );
                      })}
                    </div>
                    {error ? (
                      <p className="oc-auth-error" role="alert">
                        {error}
                      </p>
                    ) : null}
                    <button type="button" className="oc-auth-submit" onClick={signInExisting}>
                      Sign In
                    </button>
                  </div>
                )}

                <button type="button" className="oc-auth-switch" onClick={switchMode}>
                  {mode === 'create' ? (
                    <>
                      Already have an account? <u>Sign in</u>
                    </>
                  ) : (
                    <>
                      Need an account? <u>Create one</u>
                    </>
                  )}
                </button>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
