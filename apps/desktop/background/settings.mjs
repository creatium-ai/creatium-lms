import path from 'node:path';
import process from 'node:process';
import { download, subscription } from '../calendar/desktop.mjs';
import { shortcutSettings } from '../quick/settings.mjs';
import { titleBar } from '../chrome/frame.mjs';
import { reveal } from '../windows.mjs';
import { away } from './reader.mjs';
import { changePanel, localAction, panel } from './panels.mjs';

const resolve = (file) => path.resolve(import.meta.dirname, file);
const files = {
  general: resolve('preferences.html'),
  sites: resolve('preferences.html'),
  notifications: resolve('notifications.html'),
  calendar: resolve('../calendar/calendar.html'),
  shortcut: resolve('../quick/settings.html'),
};

async function paneInfo(host) {
  const { site, pane } = host;
  if (pane === 'calendar') {
    host.calendar?.dispose();
    host.calendar = subscription(host.settings, site);
  }
  return {
    pane,
    mac: process.platform === 'darwin',
    name: pane === 'calendar' ? await host.calendar?.ready : site?.label(),
    multiple: host.multiple(),
  };
}

function reminders({ site }, action) {
  if (!site) {
    return;
  }
  const run = (switched) => (switched ? { name: site.label(), away: true } : action(site));
  return site.window || site.session ? away(site).then(run) : run(false);
}

function register() {
  const all = Object.values(files);
  localAction('settings-pane', all, paneInfo);
  localAction('settings-open', all, (host, pane) => {
    if (typeof pane === 'string' && Object.hasOwn(files, pane)) {
      host.show(pane, host.site);
    }
  });
  localAction('get-reminders', files.notifications, (host) =>
    reminders(host, (site) => ({ name: site.label(), options: site.monitor.preferences() })),
  );
  localAction('save-reminders', files.notifications, (host, options) =>
    reminders(host, (site) => site.monitor.save(options)),
  );
  localAction('reminders-home', files.notifications, ({ site }) => site.openHome());
  localAction(
    'calendar-link',
    files.calendar,
    ({ calendar }, action) => calendar?.link.act(action) ?? 'window',
  );
  localAction('learning-time', files.calendar, ({ settings, calendar }, fields) =>
    download(settings, fields, calendar),
  );
  for (const [channel, handler] of Object.entries(shortcutSettings())) {
    localAction(channel, files.shortcut, (_host, value) => handler(value));
  }
}

function select(host, pane, site) {
  if (host.site) {
    host.site.invalidateSettings = undefined;
    host.site.refreshReminders = undefined;
  }
  host.calendar?.dispose();
  host.calendar = undefined;
  host.site = site;
  host.pane = pane;
  if (site && pane === 'notifications') {
    site.refreshReminders = () => changePanel(host.settings, files.notifications);
  }
  if (site && ['calendar', 'notifications'].includes(pane)) {
    site.invalidateSettings = () => host.settings?.destroy();
  }
}

export function settingsWindow(actions) {
  register();
  const host = { show, multiple: () => actions.labels().length > 1 };
  const current = (site) =>
    site && actions.find(site.data.address) === site ? site : actions.active();
  function show(pane = 'general', target = undefined) {
    const site = current(target);
    const file = files[pane];

    if (host.settings && host.pane === pane && host.site === site) {
      reveal(host.settings);
      return host.settings;
    }
    select(host, pane, site);
    if (host.settings) {
      changePanel(host.settings, file);
      reveal(host.settings);
    } else {
      const win = panel(host, 'settings', 'Settings', file.slice(0, -5), {
        width: 900,
        height: 560,
        minWidth: 320,
        minHeight: 280,
        maximizable: false,
        preload: resolve('preferences'),
        ...titleBar(),
      });
      win.once('closed', () => select(host, undefined, undefined));
    }
    return host.settings;
  }
  return show;
}
