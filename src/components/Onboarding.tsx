import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LogoMark } from './Logo';
import {
  beginMicrosoftSignIn,
  chooseFolder,
  completeOnboarding,
  isDesktop,
  listGameDrives,
  openExternal,
  persistToken,
  pollMicrosoftSignIn,
  systemInfo,
  type DeviceCodePoll,
  type DeviceCodeStart,
  type SystemInfo,
} from '../lib/bridge';
import { useCopy } from './ui';
import { uid } from '../lib/format';
import { offlineUuid } from '../lib/md5';
import { APP_VERSION } from '../core/version';
import type { Account } from '../core/types';
import { useApp } from '../state/app';

export const ONBOARDING_KEY = 'flx.onboarding.v1';
const SOUND_KEY = 'flx.onboarding.sound';

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === 'done';
  } catch {
    return false;
  }
}

type Step = 'boot' | 'folder' | 'account' | 'done';
type SignInMethod = 'microsoft' | 'offline';

const BOOT_STAGES = [
  { at: 0, label: 'Preparing workspace', note: 'Setting up the FLX launcher' },
  { at: 26, label: 'Checking game files', note: 'Looking for Minecraft and Java' },
  { at: 54, label: 'Tuning the client', note: 'Blue theme and smooth motion' },
  { at: 80, label: 'Almost ready', note: 'Opening first-run setup' },
] as const;

const RING_RADIUS = 54;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function useSetupSound() {
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) === 'off';
    } catch {
      return false;
    }
  });
  const mutedRef = useRef(muted);
  const ctxRef = useRef<AudioContext | null>(null);
  const bootPlayed = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
    try {
      localStorage.setItem(SOUND_KEY, muted ? 'off' : 'on');
    } catch {
      // Sound preference stays in memory.
    }
    if (muted && ctxRef.current) void ctxRef.current.suspend();
    else if (!muted && ctxRef.current) void ctxRef.current.resume();
  }, [muted]);

  useEffect(
    () => () => {
      const ctx = ctxRef.current;
      ctxRef.current = null;
      if (ctx) void ctx.close();
    },
    [],
  );

  const getContext = useCallback((): AudioContext | null => {
    if (mutedRef.current) return null;
    if (typeof window === 'undefined') return null;
    if (!ctxRef.current) {
      const Ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        ctxRef.current = new Ctor();
      } catch {
        return null;
      }
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  }, []);

  const note = useCallback(
    (
      frequency: number,
      offset: number,
      duration: number,
      peak: number,
      type: OscillatorType = 'sine',
    ) => {
      const ctx = getContext();
      if (!ctx) return;
      // Browsers block audio before a click. Skip the note instead of queueing
      // a burst of sounds; the next click unlocks the context.
      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => undefined);
        return;
      }
      try {
        const start = ctx.currentTime + Math.max(0, offset);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + 0.035);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.05);
      } catch {
        // Audio is decorative; a failed note never blocks setup.
      }
    },
    [getContext],
  );

  const playBoot = useCallback(() => {
    note(293.66, 0, 0.8, 0.035, 'sine');
    note(440, 0.16, 0.7, 0.032, 'sine');
    note(587.33, 0.34, 0.85, 0.034, 'sine');
    note(880, 0.58, 1.0, 0.024, 'triangle');
  }, [note]);

  const playClick = useCallback(() => {
    note(620, 0, 0.08, 0.022, 'sine');
    note(930, 0.04, 0.09, 0.012, 'sine');
  }, [note]);

  const playSuccess = useCallback(() => {
    note(523.25, 0, 0.5, 0.032, 'sine');
    note(659.25, 0.1, 0.55, 0.032, 'sine');
    note(783.99, 0.2, 0.65, 0.034, 'sine');
    note(1046.5, 0.32, 0.9, 0.024, 'triangle');
  }, [note]);

  // Unlock browser audio on the first user gesture when autoplay is blocked.
  useEffect(() => {
    const unlock = () => {
      getContext();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, [getContext]);

  return { muted, setMuted, bootPlayed, playBoot, playClick, playSuccess };
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { state, settings, updateSettings, addAccount, setActiveAccount } = useApp();
  const { muted, setMuted, bootPlayed, playBoot, playClick, playSuccess } = useSetupSound();
  const [copy, copied] = useCopy();

  const [step, setStep] = useState<Step>('boot');
  const [bootProgress, setBootProgress] = useState(0);
  const setupRef = useRef<HTMLDivElement>(null);

  const [gamePath, setGamePath] = useState(() =>
    settings.gameDirMode === 'custom' ? settings.customGameDir : '',
  );
  const [folderNote, setFolderNote] = useState<string | null>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [drives, setDrives] = useState<string[]>([]);

  const [method, setMethod] = useState<SignInMethod | null>(null);
  const [offlineName, setOfflineName] = useState('Player');
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [device, setDevice] = useState<DeviceCodeStart | null>(null);
  const [authState, setAuthState] = useState<'idle' | 'starting' | 'waiting' | 'error'>('idle');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signedInName, setSignedInName] = useState<string | null>(null);
  const finishedRef = useRef(false);

  // Each step starts at the top of the setup screen.
  useEffect(() => {
    setupRef.current?.scrollTo({ top: 0 });
  }, [step]);

  // First-run boot animation: a short, smooth progress sweep.
  useEffect(() => {
    if (step !== 'boot') return;
    const duration = 3300;
    const started = performance.now();
    let endTimer = 0;
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - started;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const pct = Math.min(100, Math.round(eased * 100));
      setBootProgress(pct);
      if (t >= 1) {
        window.clearInterval(timer);
        endTimer = window.setTimeout(() => setStep('folder'), 380);
      }
    }, 50);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(endTimer);
    };
  }, [step]);

  // Play the welcome chime once the setup screen is visible.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (bootPlayed.current) return;
      bootPlayed.current = true;
      playBoot();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [bootPlayed, playBoot]);

  useEffect(() => {
    let cancelled = false;
    void systemInfo().then((info) => {
      if (!cancelled) setSystem(info);
    });
    void listGameDrives().then((list) => {
      if (!cancelled) setDrives(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Open the Microsoft approval page as soon as a device code exists.
  useEffect(() => {
    if (!device) return;
    void openExternal(device.verificationUri);
  }, [device]);

  // Poll the official Microsoft device-code flow.
  useEffect(() => {
    if (!device || method !== 'microsoft') return;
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
      setSignedInName(result.name);
      setAuthState('idle');
      setDevice(null);
    };

    timer = window.setTimeout(poll, Math.max(3, device.intervalSeconds) * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [device, method, addAccount, state.skins]);

  // Confirmation animation, then open Home.
  const finish = useCallback(async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    await completeOnboarding();
    onDone();
  }, [onDone]);

  useEffect(() => {
    if (step !== 'done') return;
    // Save the flag as soon as setup is complete, not only when the button is
    // pressed or the animation ends. A close during the confirmation screen
    // must not replay setup on the next launch.
    void completeOnboarding();
    playSuccess();
    const timer = window.setTimeout(() => void finish(), 3000);
    return () => window.clearTimeout(timer);
  }, [step, playSuccess, finish]);

  const pickFolder = async () => {
    playClick();
    if (!isDesktop) {
      setFolderNote('The folder picker opens in the Windows app. Type a path above to use it here.');
      return;
    }
    const chosen = await chooseFolder('game');
    if (chosen) {
      setGamePath(chosen);
      setFolderNote(`Selected: ${chosen}`);
    }
  };

  const pickDrive = (drive: string) => {
    playClick();
    const base = drive.endsWith('\\') ? drive : `${drive}\\`;
    setGamePath(`${base}FLX Client`);
    setFolderNote(`Drive ${drive} selected. FLX will use the FLX Client folder on it.`);
  };

  const continueFolder = () => {
    playClick();
    const trimmed = gamePath.trim();
    if (trimmed) {
      updateSettings({ customGameDir: trimmed, gameDirMode: 'custom' });
    } else {
      updateSettings({ customGameDir: '', gameDirMode: 'default' });
    }
    setStep('account');
  };

  const startMicrosoft = async () => {
    setMethod('microsoft');
    setAuthError(null);
    setSignedInName(null);
    setDevice(null);
    if (!isDesktop) {
      setAuthState('error');
      setAuthError(
        'Microsoft sign-in runs in the Windows desktop app. In this browser preview, choose Play offline.',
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

  const chooseMethod = (next: SignInMethod) => {
    playClick();
    setOfflineError(null);
    if (next === 'offline') {
      setMethod('offline');
      setDevice(null);
      setAuthState('idle');
      setAuthError(null);
      return;
    }
    if (method === 'microsoft' && signedInName) return;
    void startMicrosoft();
  };

  const continueAccount = () => {
    if (method === 'microsoft') {
      if (!signedInName) return;
      playClick();
      setStep('done');
      return;
    }
    if (method === 'offline') {
      const name = offlineName.trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
        setOfflineError('Use 3–16 letters, numbers or underscores.');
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
      setOfflineError(null);
      playClick();
      setStep('done');
    }
  };

  const bootStage =
    [...BOOT_STAGES].reverse().find((entry) => bootProgress >= entry.at) ?? BOOT_STAGES[0];
  const defaultDir = system?.gameDir ?? null;
  const folderSummary = gamePath.trim() || defaultDir || 'Default app folder';
  const accountSummary =
    method === 'microsoft'
      ? `${signedInName ?? 'Microsoft account'} · Microsoft`
      : `${offlineName.trim() || 'Player'} · Offline`;
  const steps: Array<{ label: string; active: boolean; done: boolean }> = [
    { label: 'Install', active: step === 'folder', done: step === 'account' || step === 'done' },
    { label: 'Account', active: step === 'account', done: step === 'done' },
    { label: 'Ready', active: step === 'done', done: false },
  ];
  const canContinueAccount =
    method === 'microsoft' ? Boolean(signedInName) : method === 'offline' && offlineName.trim().length > 0;

  return (
    <div className="oc-setup" data-step={step} ref={setupRef}>
      <div className="oc-setup-bg" aria-hidden="true">
        <span className="oc-setup-orb a" />
        <span className="oc-setup-orb b" />
        <span className="oc-setup-grid" />
      </div>

      <header className="oc-setup-top">
        <div className="oc-setup-brand">
          <span className="oc-setup-logo">
            <LogoMark size={26} />
          </span>
          <span className="oc-setup-name">
            FLX <b>CLIENT</b>
          </span>
        </div>
        <ol className="oc-setup-steps" aria-label="Setup steps">
          {steps.map((entry, index) => (
            <li
              key={entry.label}
              className={`${entry.active ? 'on' : ''}${entry.done ? ' done' : ''}`}
            >
              <span>{entry.done ? <Check size={11} /> : index + 1}</span>
              {entry.label}
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="oc-setup-sound"
          onClick={() => setMuted((value) => !value)}
          aria-label={muted ? 'Turn setup sound on' : 'Mute setup sound'}
          title={muted ? 'Sound off' : 'Sound on'}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </header>

      <main className="oc-setup-main">
        {step === 'boot' ? (
          <section key="boot" className="oc-setup-stage oc-setup-boot" aria-live="polite">
            <div className="oc-setup-ring">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle className="oc-setup-ring-track" cx="60" cy="60" r={RING_RADIUS} />
                <circle
                  className="oc-setup-ring-fill"
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  strokeDasharray={RING_LENGTH}
                  strokeDashoffset={RING_LENGTH * (1 - bootProgress / 100)}
                />
              </svg>
              <span className="oc-setup-ring-logo">
                <LogoMark size={38} />
              </span>
              <span className="oc-setup-ring-orbit" aria-hidden="true" />
            </div>
            <span className="oc-setup-eyebrow">
              <Sparkles size={12} /> First-run setup
            </span>
            <h1>Setting up FLX Launcher</h1>
            <p className="oc-setup-lede">
              A clean start for your client. This takes only a few seconds.
            </p>
            <div className="oc-setup-progress">
              <div className="oc-setup-progress-top">
                <span>
                  <strong>{bootStage.label}</strong>
                  <small>{bootStage.note}</small>
                </span>
                <b>{bootProgress}%</b>
              </div>
              <div className="oc-setup-rail">
                <i style={{ width: `${Math.max(3, bootProgress)}%` }} />
              </div>
            </div>
          </section>
        ) : null}

        {step === 'folder' ? (
          <section key="folder" className="oc-setup-stage">
            <span className="oc-setup-eyebrow">
              <FolderOpen size={12} /> Step 1 of 3
            </span>
            <h1>Where should the game live?</h1>
            <p className="oc-setup-lede">
              Pick a folder or a drive for FLX game files. You can change this later in Settings.
            </p>

            <div className="oc-setup-panel">
              <label className="oc-setup-field">
                <span>Game folder</span>
                <div className="oc-setup-path">
                  <FolderOpen size={16} />
                  <input
                    value={gamePath}
                    onChange={(event) => {
                      setGamePath(event.target.value);
                      setFolderNote(null);
                    }}
                    placeholder={defaultDir ?? 'Default app folder on this PC'}
                    spellCheck={false}
                    aria-label="Game folder"
                  />
                </div>
              </label>

              <div className="oc-setup-folder-actions">
                <button type="button" className="oc-blue-btn" onClick={() => void pickFolder()}>
                  <FolderOpen size={14} /> Choose folder
                </button>
                <button
                  type="button"
                  className="oc-ghost-btn"
                  onClick={() => {
                    playClick();
                    setGamePath('');
                    setFolderNote(
                      defaultDir
                        ? `Using the default folder: ${defaultDir}`
                        : 'Using the default folder on this PC.',
                    );
                  }}
                >
                  Use default
                </button>
              </div>

              {drives.length > 0 ? (
                <div className="oc-setup-drives">
                  <span className="oc-setup-mini-label">
                    <HardDrive size={12} /> Drives on this PC
                  </span>
                  <div className="oc-setup-drive-row">
                    {drives.map((drive) => {
                      const active = gamePath.toLowerCase().startsWith(drive.toLowerCase());
                      return (
                        <button
                          key={drive}
                          type="button"
                          className={`oc-setup-drive${active ? ' on' : ''}`}
                          onClick={() => pickDrive(drive)}
                        >
                          <HardDrive size={14} />
                          {drive.replace('\\', '')} Drive
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="oc-setup-hint">
                  {isDesktop
                    ? 'Drive list is not ready. Use Choose folder to browse any drive.'
                    : 'The folder picker and drive list appear in the Windows app. You can type a path here too.'}
                </p>
              )}

              {folderNote ? <p className="oc-setup-hint ok">{folderNote}</p> : null}
              {defaultDir ? (
                <p className="oc-setup-hint">
                  Default folder: <span className="mono">{defaultDir}</span>
                </p>
              ) : null}
            </div>

            <div className="oc-setup-actions">
              <button type="button" className="oc-blue-btn lg" onClick={continueFolder}>
                Continue <ArrowRight size={15} />
              </button>
            </div>
          </section>
        ) : null}

        {step === 'account' ? (
          <section key="account" className="oc-setup-stage">
            <span className="oc-setup-eyebrow">
              <ShieldCheck size={12} /> Step 2 of 3
            </span>
            <h1>How do you want to play?</h1>
            <p className="oc-setup-lede">
              Sign in with Microsoft for online play, or start offline for local testing.
            </p>

            <div className="oc-setup-methods" role="radiogroup" aria-label="Account type">
              <button
                type="button"
                role="radio"
                aria-checked={method === 'microsoft'}
                className={`oc-setup-method${method === 'microsoft' ? ' on' : ''}`}
                onClick={() => chooseMethod('microsoft')}
              >
                <span className="oc-setup-method-ico">
                  <LogIn size={20} />
                </span>
                <span className="oc-setup-method-copy">
                  <strong>Microsoft account</strong>
                  <small>Official sign-in for licensed Minecraft: Java Edition.</small>
                </span>
                <span className="oc-setup-method-check">{method === 'microsoft' ? <Check size={13} /> : null}</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={method === 'offline'}
                className={`oc-setup-method${method === 'offline' ? ' on' : ''}`}
                onClick={() => chooseMethod('offline')}
              >
                <span className="oc-setup-method-ico">
                  <UserRound size={20} />
                </span>
                <span className="oc-setup-method-copy">
                  <strong>Play offline</strong>
                  <small>A local profile for single-player and testing. No internet needed.</small>
                </span>
                <span className="oc-setup-method-check">{method === 'offline' ? <Check size={13} /> : null}</span>
              </button>
            </div>

            {method === 'microsoft' ? (
              <div className="oc-setup-panel oc-setup-account-panel">
                {signedInName ? (
                  <div className="oc-setup-signed">
                    <span className="oc-setup-signed-ico">
                      <Check size={18} />
                    </span>
                    <div>
                      <strong>Signed in as {signedInName}</strong>
                      <span>Your login token is stored encrypted by the Windows host.</span>
                    </div>
                  </div>
                ) : device ? (
                  <>
                    <p className="oc-setup-hint">
                      Open <span className="mono">{device.verificationUri.replace('https://', '')}</span> and enter this code:
                    </p>
                    <div className="oc-setup-code-row">
                      <span className="oc-setup-code">{device.userCode}</span>
                      <button type="button" className="oc-ghost-btn sm" onClick={() => copy(device.userCode)}>
                        {copied ? <Check size={12} /> : <Copy size={12} />}
                        {copied ? 'Copied' : 'Copy code'}
                      </button>
                    </div>
                    <div className="oc-setup-device-row">
                      <span className="oc-setup-waiting">
                        <LoaderCircle size={14} className="spin" /> Waiting for approval…
                      </span>
                      <button
                        type="button"
                        className="oc-ghost-btn sm"
                        onClick={() => void openExternal(device.verificationUri)}
                      >
                        Open sign-in page
                      </button>
                      <button
                        type="button"
                        className="oc-ghost-btn sm"
                        onClick={() => {
                          setDevice(null);
                          setAuthState('idle');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                    {authState === 'error' && authError ? (
                      <p className="oc-setup-error">{authError}</p>
                    ) : null}
                  </>
                ) : authState === 'starting' ? (
                  <span className="oc-setup-waiting">
                    <LoaderCircle size={14} className="spin" /> Starting Microsoft sign-in…
                  </span>
                ) : (
                  <>
                    {(authState === 'error' || authError) && authError ? (
                      <p className="oc-setup-error">{authError}</p>
                    ) : (
                      <p className="oc-setup-hint">
                        A short code will open on microsoft.com. Approve it on the account that owns Minecraft.
                      </p>
                    )}
                    {isDesktop ? (
                      <button
                        type="button"
                        className="oc-blue-btn sm"
                        onClick={() => void startMicrosoft()}
                      >
                        <LogIn size={13} /> {authState === 'error' ? 'Try again' : 'Start Microsoft sign-in'}
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            {method === 'offline' ? (
              <div className="oc-setup-panel oc-setup-account-panel">
                <label className="oc-setup-field">
                  <span>Player name</span>
                  <div className="oc-setup-path">
                    <UserRound size={16} />
                    <input
                      value={offlineName}
                      onChange={(event) => {
                        setOfflineName(event.target.value);
                        setOfflineError(null);
                      }}
                      placeholder="Player name"
                      maxLength={16}
                      spellCheck={false}
                      aria-label="Offline player name"
                    />
                  </div>
                </label>
                <p className="oc-setup-hint">
                  3–16 letters, numbers or underscores. Offline mode works for single-player and local testing.
                </p>
                {offlineError ? <p className="oc-setup-error">{offlineError}</p> : null}
              </div>
            ) : null}

            <div className="oc-setup-actions">
              <button
                type="button"
                className="oc-ghost-btn"
                onClick={() => {
                  playClick();
                  setDevice(null);
                  setAuthState('idle');
                  setStep('folder');
                }}
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                className="oc-blue-btn lg"
                onClick={continueAccount}
                disabled={!canContinueAccount}
              >
                Continue <ArrowRight size={15} />
              </button>
            </div>
          </section>
        ) : null}

        {step === 'done' ? (
          <section key="done" className="oc-setup-stage oc-setup-done" aria-live="polite">
            <div className="oc-setup-check" aria-hidden="true">
              <span className="oc-setup-check-ring" />
              <span className="oc-setup-check-ring delay" />
              <svg viewBox="0 0 64 64">
                <circle cx="32" cy="32" r="28" />
                <path d="M19 33.5 28.5 43 46 23.5" />
              </svg>
            </div>
            <span className="oc-setup-eyebrow">
              <Sparkles size={12} /> Setup complete
            </span>
            <h1>You are ready to play</h1>
            <p className="oc-setup-lede">FLX Launcher is set up. Opening your Home page now…</p>
            <div className="oc-setup-summary">
              <div>
                <span>Game folder</span>
                <strong className="mono">{folderSummary}</strong>
              </div>
              <div>
                <span>Account</span>
                <strong>{accountSummary}</strong>
              </div>
            </div>
            <div className="oc-setup-actions">
              <button type="button" className="oc-blue-btn lg" onClick={() => void finish()}>
                Open Home <ArrowRight size={15} />
              </button>
            </div>
          </section>
        ) : null}
      </main>

      <footer className="oc-setup-foot">
        <span>
          FLX CLIENT <b>{APP_VERSION}</b>
        </span>
        <span className="grow" />
        <span>Not affiliated with Mojang</span>
      </footer>
    </div>
  );
}
