import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';

export const app = Object.assign(new EventEmitter(), {
  getAppPath: () => '',
  getLoginItemSettings: () => ({}),
  dock: { setBadge() {} },
});
export const Menu = { getApplicationMenu() {} };
export const handlers = new Map();
export const ipcMain = { handle: (name, handler) => handlers.set(name, handler) };
export const dialog = { showMessageBox: async (_host, _question) => ({ response: 0 }) };
export const session = { fromPartition: () => ({ cookies: new EventEmitter() }) };
export class BrowserWindow extends EventEmitter {
  static getAllWindows() {
    return [];
  }
  webContents = Object.assign(new EventEmitter(), {
    session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {} },
    setWindowOpenHandler() {},
    mainFrame: { url: '' },
  });
  setMenuBarVisibility() {}
  loadFile(file) {
    this.webContents.mainFrame.url = pathToFileURL(file).href;
  }
}

export const net = {},
  powerMonitor = {},
  shell = {},
  systemPreferences = {},
  globalShortcut = {};
export const nativeImage = {},
  nativeTheme = {},
  screen = {},
  Tray = {},
  Notification = {};
