import { net, powerMonitor } from 'electron';
import { closePanels, today } from './panels.mjs';
import { Monitor } from './monitor.mjs';
import { watchAccount } from './account.mjs';
import { away, read } from './reader.mjs';
import { courseRequest } from './request.mjs';
import { notify } from './notice.mjs';
const power = () => ({ battery: powerMonitor.isOnBatteryPower(), offline: !net.isOnline() });
export function trackSite(site, background) {
  const { data } = site;
  site.openHome = () => background.openHome(site);
  site.monitor = new Monitor(data, {
    returnIfAway: async () => {
      if (await away(site)) {
        await site.openHome();
      }
    },
    power,
    sites: background.data.sites,
    read: (automatic) => read(site, automatic, courseRequest, true),
    renamed: () => background.changed?.(),
    commit: () => {
      if (!background.store.readOnly) {
        background.store.commit();
      }
      background.badge();
      site.refreshBar?.();
    },
    pause: () => background.data.pause,
    close: () => closePanels(site),
    open: (route, company) => (route ? background.open(site, route, company) : site.openHome()),
    show: (title, click, detail) =>
      notify(detail?.title ?? title, site.label(), click, {
        name: site.label(),
        picture: site.picture,
        action: detail?.action ?? 'Open',
        later: detail?.key ? () => today(site, undefined, undefined, detail.key) : undefined,
      }),
  });
  site.unsubscribe = watchAccount(site);
}

export function rememberSize(win, store) {
  win.on('close', () => {
    const { width, height } = win.getNormalBounds();
    store.data.size = { width, height };
    store.remember();
  });
}
