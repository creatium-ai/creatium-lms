import path from 'node:path';
import process from 'node:process';
import { setInterval } from 'node:timers';
import { app, dialog, net, powerMonitor, session } from 'electron';
import { watchName } from '../site-name.mjs';
import { openSaved } from './open.mjs';
import { createTray } from './tray.mjs';
import { closePanels, owner, registerPanels, today } from './panels.mjs';
import { preferences } from './preferences.mjs';
import { openStore, newSite } from './store.mjs';
import { Monitor } from './monitor.mjs';
import { watchAccount, watchWindow } from './account.mjs';
import { read } from './reader.mjs';
import { courseRequest } from './request.mjs';
import { watchBadge } from './badge.mjs';
import { installLinks } from './links.mjs';
import { notify } from './notice.mjs';

const temporary = process.argv.includes('--hidden');
const partition = (data) => (temporary ? '' : 'persist:') + 'lms-' + data.partition;
const power = () => ({ battery: powerMonitor.isOnBatteryPower(), offline: !net.isOnline() });

export class Background {
  #links = installLinks();
  #sites = new Map();
  #pending = new Map();
  #quitting = false;

  constructor(connect, select) {
    this.connect = connect;
    this.select = select;
    app.on('before-quit', () => {
      this.#quitting = true;
    });
    app.on('window-all-closed', () => this.closed());
    app.on('will-quit', () => this.tray?.destroy());
  }

  start(file = temporary ? null : path.join(app.getPath('userData'), 'background.json')) {
    this.store = openStore(file);
    this.data = this.store.data;
    this.badge = watchBadge(this.data.sites);
    this.badge();
    registerPanels();
    this.data.sites.forEach((data) => this.track(data));
    this.settings = preferences({
      add: this.select,
      commit: this.store.commit,
      find: (address) => this.#sites.get(address),
      labels: () => this.labels(),
      remove: (address) => this.remove(address),
    });
    if (!temporary) {
      this.startTray();
    }
    this.launch();
  }

  startTray() {
    this.tray = createTray({
      open: () => this.open(),
      settings: this.settings,
      today: (bounds) => (this.active() ? today(this.active(), bounds) : this.select()),
      isPaused: () => this.data.pause > Date.now(),
      pause: (paused) => {
        this.data.pause = paused ? Date.now() + 3600000 : 0;
        this.store.commit();
        this.tick();
      },
    });
    powerMonitor.on('resume', () => this.tick(true));
    setInterval(() => this.tick(), 15000).unref();
    this.tick();
  }

  launch() {
    app.on('activate', () => this.open());
    const linked = this.#links({
      open: () => this.open(),
      addresses: () => this.addresses(),
      visit: ({ address, route }) => this.open(this.#sites.get(address), route),
    });
    const login = process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin;
    if (!linked && !process.argv.includes('--background') && !login) {
      this.select();
    }
  }

  closed() {
    if (!this.#quitting && this.tray && !this.data.explained) {
      this.data.explained = true;
      this.store.commit();
      const icon = process.platform === 'darwin' ? 'menu bar' : 'tray';
      this.hint = notify(
        app.name + ' is still running',
        'Use the ' + icon + ' icon to open it or quit.',
        () => this.open(),
      );
    }
  }

  tick(resumed = false) {
    for (const { monitor } of this.#sites.values()) {
      if (resumed) {
        monitor.resume();
      }
      void monitor.tick();
    }
  }

  addresses() {
    return [...this.#sites.keys()];
  }

  labels() {
    return [...this.#sites].map(([address, site], index) => ({
      address,
      name: site.label || 'Your LMS' + (this.#sites.size > 1 ? ' ' + (index + 1) : ''),
    }));
  }

  active() {
    return this.#sites.get(this.data.active) ?? this.#sites.values().next().value;
  }

  open(site = this.active(), route, company) {
    return openSaved(this.#sites, site, route, this, company);
  }

  warn() {
    return dialog.showMessageBox({ message: 'This page belongs to another company.' });
  }

  prepare(address) {
    const data = this.#sites.get(address)?.data ?? newSite(address);
    this.#pending.set(address, data);
    return { partition: partition(data), data, commit: this.store.commit };
  }

  failed(address) {
    const data = this.#pending.get(address);
    this.#pending.delete(address);
    if (data && !this.#sites.has(address)) {
      void session.fromPartition(partition(data)).clearData();
    }
  }

  attach(win, address) {
    const data = this.#pending.get(address);
    this.#pending.delete(address);
    if (!this.#sites.has(address)) {
      this.data.sites.push(data);
      this.track(data);
    }
    const site = this.#sites.get(address);
    site.window = win;
    watchName(win, site);
    owner(win, site);
    const focus = () => {
      this.data.active = address;
      this.store.commit();
    };
    focus();
    win.on('focus', focus);
    win.once('closed', () => {
      site.window = undefined;
      if (temporary && this.#sites.has(address)) {
        void this.remove(address);
      }
    });
    if (!temporary) {
      watchWindow(site);
    }
  }

  track(data) {
    const site = { data, session: session.fromPartition(partition(data)) };
    this.#sites.set(data.address, site);
    site.monitor = new Monitor(data, {
      power,
      sites: this.data.sites,
      read: (automatic) => read(site, automatic, courseRequest),
      commit: () => {
        this.store.commit();
        this.badge();
      },
      pause: () => this.data.pause,
      close: () => {
        site.label = undefined;
        closePanels(site);
      },
      open: (route, company) => this.open(site, route, company),
      show: (title, click) => notify(title, site.label || 'Your LMS', click),
    });
    site.unsubscribe = watchAccount(site);
  }

  async remove(address) {
    const site = this.#sites.get(address);
    if (!site || this.#pending.has(address)) {
      throw new Error('LMS is busy');
    }
    site.unsubscribe();
    site.monitor.reset(true);
    this.#sites.delete(address);
    site.window?.destroy();
    this.data.sites.splice(this.data.sites.indexOf(site.data), 1);
    this.badge();
    if (this.data.active === address) {
      delete this.data.active;
    }
    this.store.commit();
    await site.session.closeAllConnections();
    await site.session.clearData();
    await site.session.clearAuthCache();
  }
}
