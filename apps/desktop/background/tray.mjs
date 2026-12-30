import path from 'node:path';
import process from 'node:process';
import { existsSync } from 'node:fs';
import { app, Menu, nativeImage, nativeTheme, screen, Tray } from 'electron';

const mac = process.platform === 'darwin';

export function trayTone(mac, dark) {
  return !mac && dark ? 'light' : 'dark';
}

function icon() {
  const tone = trayTone(mac, nativeTheme.shouldUseDarkColorsForSystemIntegratedUI);
  if (app.isPackaged) {
    const asset = path.join(process.resourcesPath, 'tray-' + tone + '.png');
    if (existsSync(asset)) {
      const image = nativeImage.createFromPath(asset);
      if (!image.isEmpty()) {
        if (mac) {
          image.setTemplateImage(true);
        }
        return image;
      }
    }
  }
  const name = 'book-' + tone + '.png';
  const image = nativeImage.createFromPath(path.join(import.meta.dirname, name));
  if (mac) {
    image.setTemplateImage(true);
  }
  return image;
}

export function place(panel, bounds) {
  const point = bounds?.width ? bounds : screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(point).workArea;
  const [width, height] = panel.getSize();
  const left = Math.round(point.x + (point.width ?? 0) / 2 - width / 2);
  const top = point.y < area.y + area.height / 2 ? area.y + 8 : area.y + area.height - height - 8;
  panel.setPosition(
    Math.max(area.x, Math.min(left, area.x + area.width - width)),
    Math.max(area.y, top),
  );
}

function openMenu(actions) {
  const sites = actions.sites();
  if (sites.length < 2) {
    return {
      label: (sites[0] ? 'Open ' + sites[0].label() : 'Open LMS').replaceAll('&', '&&'),
      click: () => actions.open(),
    };
  }
  return {
    label: 'Open LMS',
    submenu: sites.map((site) => ({
      label: site.label().replaceAll('&', '&&'),
      click: () => actions.open(site),
    })),
  };
}

export function createTray(actions) {
  const tray = new Tray(icon());
  let company;
  function brand(name, image) {
    company = image?.resize({ width: 18, height: 18 });
    tray.setToolTip(name);
    tray.setImage(company ?? icon());
  }
  tray.setToolTip(app.name);
  const today = () => actions.today(tray.getBounds());
  tray.on('click', today);
  // A persistent context menu consumes primary clicks on macOS.
  tray.on('right-click', () => {
    const paused = actions.isPaused();
    tray.popUpContextMenu(
      Menu.buildFromTemplate([
        openMenu(actions),
        { label: 'Today and next', click: today },
        { type: 'separator' },
        {
          label: paused ? 'Resume notifications' : 'Pause notifications for 1 hour',
          click: () => actions.pause(!paused),
        },
        { label: 'Settings', click: actions.settings },
        { type: 'separator' },
        { label: 'Quit', click: () => app.quit() },
      ]),
    );
  });
  nativeTheme.on('updated', () => {
    if (!tray.isDestroyed()) {
      tray.setImage(company ?? icon());
    }
  });
  return Object.assign(tray, { brand });
}
