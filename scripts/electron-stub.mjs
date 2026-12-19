/** Minimal Electron stand-in so host modules can be exercised in plain Node. */

const base = '/tmp/flerix-host-check';

export const app = {
  getPath(name) {
    if (name === 'appData') return base;
    if (name === 'userData') return `${base}/userData`;
    if (name === 'documents') return `${base}/documents`;
    if (name === 'pictures') return `${base}/pictures`;
    return `${base}/${name}`;
  },
};

export const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: () => Buffer.from(''),
  decryptString: () => '',
};

export const BrowserWindow = class {};
export const dialog = {};
export const ipcMain = { handle() {}, on() {} };
export const shell = {};

export default { app, safeStorage, BrowserWindow, dialog, ipcMain, shell };
