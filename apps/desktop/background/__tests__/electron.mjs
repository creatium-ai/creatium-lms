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
  visible = false;
  isMinimized() {
    return false;
  }
  show() {
    this.visible = true;
  }
  focus() {}
  destroy() {
    this.emit('closed');
  }
  static getAllWindows() {
    return [];
  }
  webContents = Object.assign(new EventEmitter(), {
    session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {} },
    setWindowOpenHandler() {},
    isDestroyed: () => false,
    mainFrame: { url: '' },
  });
  setMenuBarVisibility() {}
  async loadFile(file) {
    this.webContents.mainFrame.url = pathToFileURL(file).href;
    this.webContents.emit('did-navigate');
  }
}

export const WebContentsView = class {},
  clipboard = {},
  net = {},
  powerMonitor = {},
  shell = {},
  systemPreferences = {},
  globalShortcut = {};
export const nativeImage = {},
  nativeTheme = {},
  screen = {},
  Tray = {},
  Notification = {};
