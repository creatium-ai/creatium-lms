import path from 'node:path';
import process from 'node:process';
import { setInterval } from 'node:timers';
import { app, dialog, powerMonitor, session } from 'electron';
import { isQuitting } from '../windows.mjs';
import { siteDetails, siteLabel, watchName } from '../site-name.mjs';
import { openSaved, returnHome } from './open.mjs';
import { createTray } from './tray.mjs';
import { owner, registerPanels, today } from './panels.mjs';
import { preferences } from './preferences.mjs';
import { clearPartition, openStore, newSite } from './store.mjs';
import { rememberSize, trackSite } from './track.mjs';
import { watchWindow } from './account.mjs';

import { watchBadge } from './badge.mjs';
import { installLinks } from './links.mjs';
import { shortcut } from '../provision.mjs';
import { stillRunning } from './notice.mjs';

const temporary = process.argv.includes('--hidden');
const partition = (id) => (temporary ? '' : 'persist:') + 'lms-' + id;

export class Background {
  changed;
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
    this.find = (address) => this.#sites.get(address);
    this.settings = preferences({
      active: () => this.active(),
      commit: this.store.commit,
      find: this.find,
      labels: () => this.labels(),
      remove: (address) => this.remove(address),
    });
    if (!temporary && !process.argv.includes('--sample-lesson')) {
      this.startTray();
    }
  }

  startTray() {
    this.tray = createTray({
      open: (site) => this.openHome(site),
      sites: () => [...this.#sites.values()],
      settings: () => this.settings(),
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

  launch(address = undefined) {
    app.on('activate', () => this.open());
    const linked = this.#links({
      open: () => this.open(),
      shortcut: (id) => {
        const site = [...this.#sites.values()].find((entry) => entry.data.partition === id);
        return site ? this.openHome(site) : false;
      },
      connect: this.connect,
      addresses: () => this.addresses(),
      visit: ({ address, route }) => this.open(this.#sites.get(address), route),
    });
    const login = process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin;
    if (address && !shortcut(process.argv)) {
      void this.connect(address);
    } else if (!linked && !process.argv.includes('--background') && !login) {
      void this.open();
    }
  }

  closed() {
    if (!isQuitting() && this.tray && !this.data.explained) {
      this.data.explained = true;
      this.store.remember();
      this.hint = stillRunning(() => this.open(), this.active());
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

  async openHome(site = this.active()) {
    const win = site?.window;
    if ((await this.open(site)) && win && site.window === win) {
      await returnHome(site, win);
    }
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

  attach(win, address) {
    const data = this.#pending.get(address);
    this.#pending.delete(address);
    if (!this.#sites.has(address)) {
      this.data.sites.push(data);
      this.track(data);
    }
    const site = this.#sites.get(address);
    site.window = win;
    watchName(win, data, () => {
      this.store.remember();
      this.changed?.();
    });
    rememberSize(win, this.store);
    owner(win, site);
    site.settings = (pane) => this.settings(pane, site);
    const focus = () => {
      this.data.active = address;
      this.store.remember();
      this.changed?.();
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
    trackSite(site, this);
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
    this.changed?.(site);
    await clearPartition(this.store, site.data.partition, site.session);
  }
}
