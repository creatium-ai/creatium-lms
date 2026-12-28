import path from 'node:path';
import process from 'node:process';
import { setInterval } from 'node:timers';
import { app, dialog, net, powerMonitor, session } from 'electron';
import { isQuitting } from '../windows.mjs';
import { siteDetails, siteLabel, watchName } from '../site-name.mjs';
import { openSaved } from './open.mjs';
import { createTray } from './tray.mjs';
import { closePanels, owner, registerPanels, today } from './panels.mjs';
import { preferences } from './preferences.mjs';
import { clearPartition, openStore, newSite } from './store.mjs';
import { Monitor } from './monitor.mjs';
import { watchAccount, watchWindow } from './account.mjs';
import { read } from './reader.mjs';
import { courseRequest } from './request.mjs';
import { watchBadge } from './badge.mjs';
import { installLinks } from './links.mjs';
import { notify } from './notice.mjs';

const temporary = process.argv.includes('--hidden');
const partition = (id) => (temporary ? '' : 'persist:') + 'lms-' + id;
const power = () => ({ battery: powerMonitor.isOnBatteryPower(), offline: !net.isOnline() });

export class Background {
  #links = installLinks();
  #sites = new Map();
  #pending = new Map();

  constructor(connect, select) {
    this.connect = connect;
    this.select = select;
    app.on('window-all-closed', () => this.closed());
    app.on('will-quit', () => this.tray?.destroy());
  }

  start(file = temporary ? null : path.join(app.getPath('userData'), 'background.json')) {
    this.store = openStore(file, () => void this.warn('Could not save LMS settings.'));
    this.data = this.store.data;
    for (const id of this.data.pendingDeletion ?? []) {
      const saved = session.fromPartition(partition(id));
      void clearPartition(this.store, id, saved).catch(() =>
        this.warn('Could not clear LMS data. Cleanup will retry on restart.'),
      );
    }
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
      open: (site) => this.open(site),
      sites: () => [...this.#sites.values()],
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
    if (!isQuitting() && this.tray && !this.data.explained) {
      this.data.explained = true;
      this.store.remember();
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
    return this.data.sites.map(siteDetails);
  }

  active() {
    return this.#sites.get(this.data.active) ?? this.#sites.values().next().value;
  }

  open(site = this.active(), route, company) {
    return openSaved(this.#sites, site, route, this, company);
  }

  warn(message) {
    return dialog.showMessageBox({ message });
  }

  prepare(address) {
    const data = this.#sites.get(address)?.data ?? newSite(address);
    this.#pending.set(address, data);
    return { partition: partition(data.partition), data, commit: this.store.commit };
  }

  failed(address) {
    const data = this.#pending.get(address);
    this.#pending.delete(address);
    if (data && !this.#sites.has(address)) {
      void session.fromPartition(partition(data.partition)).clearData();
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
    watchName(win, data, this.store.remember);
    owner(win, site);
    const focus = () => {
      this.data.active = address;
      this.store.remember();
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
    return site;
  }

  track(data) {
    const site = {
      data,
      session: session.fromPartition(partition(data.partition)),
      label: () => siteLabel(data, this.data.sites),
    };
    this.#sites.set(data.address, site);
    site.monitor = new Monitor(data, {
      power,
      sites: this.data.sites,
      read: (automatic) => read(site, automatic, courseRequest),
      commit: () => {
        if (!this.store.readOnly) {
          this.store.commit();
        }
        this.badge();
      },
      pause: () => this.data.pause,
      close: () => closePanels(site),
      open: (route, company) => this.open(site, route, company),
      show: (title, click) => notify(title, site.label(), click),
    });
    site.unsubscribe = watchAccount(site);
  }

  async remove(address) {
    const site = this.#sites.get(address);
    if (!site || this.#pending.has(address)) {
      throw new Error('LMS is busy');
    }
    this.store.queueRemoval(site.data);
    site.unsubscribe();
    site.monitor.reset(true);
    this.#sites.delete(address);
    site.window?.destroy();
    this.badge();
    await clearPartition(this.store, site.data.partition, site.session);
  }
}
