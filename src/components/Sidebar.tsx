import { Link, NavLink } from 'react-router-dom';
import {
  Boxes,
  ChevronRight,
  Crosshair,
  Download,
  Gauge,
  House,
  Image as ImageIcon,
  Info,
  Layers,
  PackageOpen,
  Play,
  Settings,
  Shirt,
  Sparkles,
  Sun,
  UserRound,
} from 'lucide-react';
import { LogoMark, LogoWord } from './Logo';
import { SkinHead } from './SkinViewer';
import { isDesktop } from '../lib/bridge';
import { APP_VERSION, APP_NAME } from '../core/version';
import { useApp } from '../state/app';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof House;
  end?: boolean;
  badge?: 'mods' | 'modpacks' | 'installs';
}

const NAV: NavEntry[] = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/play', label: 'Play', icon: Play },
  { to: '/mods', label: 'Mods', icon: Boxes, badge: 'mods' },
  { to: '/modpacks', label: 'Modpacks', icon: PackageOpen, badge: 'modpacks' },
  { to: '/resource-packs', label: 'Resource Packs', icon: ImageIcon },
  { to: '/shaders', label: 'Shader Packs', icon: Sun },
  { to: '/versions', label: 'Versions', icon: Layers },
  { to: '/installs', label: 'Installs', icon: Download, badge: 'installs' },
  { to: '/cosmetics', label: 'Cosmetics', icon: Sparkles },
  { to: '/skins', label: 'Skins', icon: Shirt },
  { to: '/performance', label: 'Performance', icon: Gauge },
  { to: '/hud', label: 'HUD Editor', icon: Crosshair },
  { to: '/accounts', label: 'Accounts', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/about', label: 'About', icon: Info },
];

export function Sidebar() {
  const { state, activeAccount, activeSkin } = useApp();
  const enabledMods = state.mods.filter((mod) => mod.enabled).length;
  const modpacks = state.modpacks.length;
  const installs = state.installed.length;

  const countFor = (badge: NavEntry['badge']): string | undefined => {
    if (badge === 'mods' && enabledMods > 0) return String(enabledMods);
    if (badge === 'modpacks' && modpacks > 0) return String(modpacks);
    if (badge === 'installs' && installs > 0) return String(installs);
    return undefined;
  };

  return (
    <aside className="sidebar" aria-label="Primary">
      <div className="side-logo">
        <div className="logo-mark">
          <LogoMark size={46} />
        </div>
        <div className="logo-text">
          <LogoWord />
        </div>
      </div>

      <nav className="side-scroll">
        {NAV.map((item) => {
          const Icon = item.icon;
          const badge = countFor(item.badge);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              title={item.label}
            >
              <span className="nav-icon-wrap">
                <Icon className="nav-icon" size={15} strokeWidth={1.8} />
              </span>
              <span className="nav-text">{item.label}</span>
              {badge ? <span className="nav-badge">{badge}</span> : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="side-foot">
        <Link to="/accounts" className="account-chip" title="Accounts">
          <span className="avatar">
            {activeSkin ? (
              <SkinHead skinUrl={activeSkin.dataUrl} size={34} alt="" />
            ) : activeAccount ? (
              activeAccount.name.slice(0, 1).toUpperCase()
            ) : (
              <UserRound size={15} />
            )}
          </span>
          <span className="account-meta">
            <strong>{activeAccount?.name ?? 'No account'}</strong>
            <span className="side-online">
              <span className="dot" />
              {isDesktop ? 'Online' : 'Web'}
            </span>
          </span>
          <ChevronRight size={14} className="chev" />
        </Link>
        <div className="side-version-row">
          <span>{APP_NAME}</span>
          <span>v{APP_VERSION}</span>
        </div>
      </div>
    </aside>
  );
}
