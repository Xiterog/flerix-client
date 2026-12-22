import { NavLink } from 'react-router-dom';
import { Boxes, House, Play, Settings, Shirt, Sparkles, UserRound } from 'lucide-react';
import { LogoMark } from './Logo';
import { APP_VERSION } from '../core/version';
import { useApp } from '../state/app';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof House;
  end?: boolean;
  badge?: 'mods';
}

const MAIN: NavEntry[] = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/play', label: 'Play', icon: Play },
  { to: '/cosmetics', label: 'Cosmetics', icon: Sparkles },
  { to: '/skins', label: 'Skins', icon: Shirt },
  { to: '/mods', label: 'Mods', icon: Boxes, badge: 'mods' },
  { to: '/accounts', label: 'Accounts', icon: UserRound },
];

const FOOT: NavEntry[] = [{ to: '/settings', label: 'Settings', icon: Settings }];

export function Sidebar() {
  const { state } = useApp();
  const enabledMods = state.mods.filter((mod) => mod.enabled).length;

  const renderItem = (item: NavEntry) => {
    const Icon = item.icon;
    const badge = item.badge === 'mods' && enabledMods > 0 ? String(enabledMods) : undefined;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={({ isActive }) => `oc-lf-nav${isActive ? ' on' : ''}`}
        title={item.label}
      >
        <Icon size={17} strokeWidth={1.9} />
        <span>{item.label}</span>
        {badge ? <span className="oc-lf-nav-badge">{badge}</span> : null}
      </NavLink>
    );
  };

  return (
    <aside className="oc-lf-sidebar" aria-label="Primary">
      <div className="oc-lf-brand">
        <span className="oc-lf-brand-mark">
          <LogoMark size={30} />
        </span>
        <span className="oc-lf-brand-text">
          <strong>FLX</strong> Client
        </span>
      </div>

      <nav className="oc-lf-nav-list" aria-label="Main">
        {MAIN.map(renderItem)}
      </nav>

      <div className="oc-lf-nav-foot">
        {FOOT.map(renderItem)}
        <div className="oc-lf-version">FLX CLIENT v{APP_VERSION}</div>
      </div>
    </aside>
  );
}
