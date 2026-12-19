import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import { Sidebar } from '../src/components/Sidebar';
import { ClientMenu } from '../src/components/ClientMenu';
import { AppProvider } from '../src/state/app';
import { LauncherProvider } from '../src/state/launcher';
import Home from '../src/pages/Home';
import Play from '../src/pages/Play';
import Mods from '../src/pages/Mods';
import Modpacks from '../src/pages/Modpacks';
import Versions from '../src/pages/Versions';
import Cosmetics from '../src/pages/Cosmetics';
import SkinManager from '../src/pages/SkinManager';
import Performance from '../src/pages/Performance';
import HudEditor from '../src/pages/HudEditor';
import Accounts from '../src/pages/Accounts';
import Shaders from '../src/pages/Shaders';
import ResourcePacks from '../src/pages/ResourcePacks';
import SettingsPage from '../src/pages/SettingsPage';
import About from '../src/pages/About';

export interface PageResult {
  page: string;
  length: number;
  error: string | null;
  html: string;
}

const PAGES: Array<[string, () => ReactElement]> = [
  ['Home', Home],
  ['Play', Play],
  ['Mods', Mods],
  ['Modpacks', Modpacks],
  ['Versions', Versions],
  ['Cosmetics', Cosmetics],
  ['SkinManager', SkinManager],
  ['Performance', Performance],
  ['HudEditor', HudEditor],
  ['Accounts', Accounts],
  ['Shaders', Shaders],
  ['ResourcePacks', ResourcePacks],
  ['Settings', SettingsPage],
  ['About', About],
];

export function renderClientMenu(): string {
  return renderToStaticMarkup(
    <AppProvider>
      <LauncherProvider>
        <MemoryRouter initialEntries={['/']}>
          <ClientMenu open onClose={() => undefined} />
        </MemoryRouter>
      </LauncherProvider>
    </AppProvider>,
  );
}

export function renderSidebar(): string {
  return renderToStaticMarkup(
    <AppProvider>
      <MemoryRouter initialEntries={['/']}>
        <Sidebar />
      </MemoryRouter>
    </AppProvider>,
  );
}

export function renderEveryPage(): PageResult[] {
  return PAGES.map(([name, Page]) => {
    try {
      const html = renderToStaticMarkup(
        <AppProvider>
          <LauncherProvider>
            <MemoryRouter initialEntries={['/']}>
              <Page />
            </MemoryRouter>
          </LauncherProvider>
        </AppProvider>,
      );
      return { page: name, length: html.length, error: null, html };
    } catch (error) {
      return {
        page: name,
        length: 0,
        error: error instanceof Error ? `${error.message}` : String(error),
        html: '',
      };
    }
  });
}
