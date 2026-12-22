import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ClientMenu } from './components/ClientMenu';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { UpdateBanner } from './components/UpdateBanner';
import { Toasts } from './components/Toasts';
import { Onboarding, hasCompletedOnboarding } from './components/Onboarding';
import { StartupIntro } from './components/StartupIntro';
import { LogoMark } from './components/Logo';
import { isDesktop, onboardingDone, syncPresence } from './lib/bridge';
import { LOADER_LABEL } from './core/mods';
import { artForVersion } from './core/versionArt';
import { DISCORD_APPLICATION_ID } from './core/discord';
import { AppProvider, useApp } from './state/app';
import { LauncherProvider, useLauncher } from './state/launcher';
import { InstallsProvider } from './state/installs';
import { SocialProvider } from './state/social';
import Home from './pages/Home';
import Play from './pages/Play';
import Mods from './pages/Mods';
import Modpacks from './pages/Modpacks';
import Shaders from './pages/Shaders';
import ResourcePacks from './pages/ResourcePacks';
import Versions from './pages/Versions';
import Installs from './pages/Installs';
import Wardrobe from './pages/Wardrobe';
import Cosmetics from './pages/Cosmetics';
import Accounts from './pages/Accounts';
import SettingsPage from './pages/SettingsPage';

function Shell() {
  const location = useLocation();
  const { settings } = useApp();
  const launcher = useLauncher();
  const ambienceRef = useRef<HTMLDivElement>(null);
  const [clientMenuOpen, setClientMenuOpen] = useState(false);

  // Discord presence follows the launcher and game state through the host.
  useEffect(() => {
    if (!isDesktop) return;
    void syncPresence({
      enabled: DISCORD_APPLICATION_ID.length > 0,
      clientId: DISCORD_APPLICATION_ID,
      running: launcher.running,
      versionId: settings.selectedVersionId,
      loader: LOADER_LABEL[settings.selectedLoader],
      startedAt: launcher.startedAt ? Date.parse(launcher.startedAt) : null,
    });
  }, [settings.selectedVersionId, settings.selectedLoader, launcher.running, launcher.startedAt]);

  // The background follows the pointer with a gentle parallax, written to CSS variables.
  useEffect(() => {
    const node = ambienceRef.current;
    if (!node) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const x = event.clientX / Math.max(1, window.innerWidth) - 0.5;
        const y = event.clientY / Math.max(1, window.innerHeight) - 0.5;
        node.style.setProperty('--px', x.toFixed(3));
        node.style.setProperty('--py', y.toFixed(3));
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  // Right Shift opens the client menu, like a Lunar-style client.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'ShiftRight' || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      setClientMenuOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <div className="oc-ambience" ref={ambienceRef} aria-hidden="true">
        <div className="oc-ambience-move">
          <div className="oc-ambience-image-wrap" key={settings.selectedVersionId}>
            <div
              className="oc-ambience-image"
              style={{ backgroundImage: `url(${artForVersion(settings.selectedVersionId)})` }}
            />
          </div>
        </div>
        <span className="oc-ambience-glow a" />
        <span className="oc-ambience-glow b" />
        <div className="oc-ambience-shade" />
        <div className="oc-ambience-grain" />
      </div>
      <div className="oc-shell">
        <Sidebar />
        <div className="oc-workspace">
          <Topbar />
          <main className="oc-main">
          <div className="oc-page page-inner" key={location.pathname}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/play" element={<Play />} />
              <Route path="/browse" element={<Navigate to="/mods" replace />} />
              <Route path="/mods" element={<Mods />} />
              <Route path="/modpacks" element={<Modpacks />} />
              <Route path="/shaders" element={<Shaders />} />
              <Route path="/resource-packs" element={<ResourcePacks />} />
              <Route path="/versions" element={<Versions />} />
              <Route path="/installs" element={<Installs />} />
              <Route path="/wardrobe" element={<Navigate to="/skins" replace />} />
              <Route path="/skins" element={<Wardrobe />} />
              <Route path="/cosmetics" element={<Cosmetics />} />
              <Route path="/hud" element={<Navigate to="/settings" replace />} />
              <Route path="/about" element={<Navigate to="/settings" replace />} />
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Home />} />
            </Routes>
            </div>
          </main>
        </div>
      </div>
      <ClientMenu open={clientMenuOpen} onClose={() => setClientMenuOpen(false)} />
      <UpdateBanner />
      <Toasts />
    </>
  );
}

function AppBody() {
  const navigate = useNavigate();
  const [onboarded, setOnboarded] = useState<boolean | null>(() =>
    isDesktop ? null : hasCompletedOnboarding() ? true : false,
  );

  // The desktop host stores the setup flag in its user data folder, so a
  // cleared Chromium storage cannot replay the first-run setup.
  useEffect(() => {
    if (onboarded !== null) return;
    let cancelled = false;
    void onboardingDone().then((done) => {
      if (!cancelled) setOnboarded(done);
    });
    return () => {
      cancelled = true;
    };
  }, [onboarded]);

  if (onboarded === null) {
    return (
      <div className="oc-setup oc-setup-loading" aria-busy="true">
        <div className="oc-setup-load" role="status">
          <span className="oc-setup-load-logo">
            <LogoMark size={50} />
          </span>
          <span className="oc-setup-load-bar" aria-hidden="true">
            <i />
          </span>
          <span className="oc-setup-load-text">Loading FLX CLIENT…</span>
        </div>
      </div>
    );
  }

  if (!onboarded) {
    return (
      <Onboarding
        onDone={() => {
          setOnboarded(true);
          navigate('/', { replace: true });
        }}
      />
    );
  }

  return <Shell />;
}

export default function App() {
  const [introDone, setIntroDone] = useState(false);
  return (
    <>
      <AppProvider>
        <LauncherProvider>
          <InstallsProvider>
            <SocialProvider>
              <AppBody />
            </SocialProvider>
          </InstallsProvider>
        </LauncherProvider>
      </AppProvider>
      {!introDone ? <StartupIntro onDone={() => setIntroDone(true)} /> : null}
    </>
  );
}
