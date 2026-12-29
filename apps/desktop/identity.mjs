/* global fetch */
import { app, Menu, nativeImage, shell } from 'electron';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { icon } from './brand.mjs';
import { shortcuts } from './company-links.mjs';
import { pageOf } from './chrome/page.mjs';
import { convertPicture } from './chrome/picture.mjs';
import { picturePNG, publicLook, safePicture } from './look.mjs';

const book = join(import.meta.dirname, icon);
const installed =
  process.platform === 'win32' &&
  app.isPackaged &&
  !process.env.PORTABLE_EXECUTABLE_FILE &&
  !process.argv.includes('--sample-lesson');
const original = app.name;

function restoreIcon(site) {
  if (site.file) {
    return;
  }
  const folder = join(app.getPath('userData'), 'company-icons');
  site.file = join(folder, site.data.partition + '.png');
  site.iconFile = join(folder, site.data.partition + '.ico');
  try {
    mkdirSync(folder, { recursive: true });
    if (statSync(site.file).size > 600 * 1024) {
      return;
    }
    const bytes = readFileSync(site.file);
    if (safePicture('image/png', bytes)) {
      const image = nativeImage.createFromBuffer(bytes);
      if (!image.isEmpty()) {
        site.image = image;
      }
    }
  } catch {
    // Optional cache. A new profile starts with the bundled book.
  }
}

function saveIcon(site, png) {
  if (png === null) {
    site.image = undefined;
    rmSync(site.file, { force: true });
    rmSync(site.iconFile, { force: true });
    return;
  }
  const image = nativeImage.createFromBuffer(png);
  if (image.isEmpty()) {
    return;
  }
  writeFileSync(site.file + '.tmp', image.toPNG());
  renameSync(site.file + '.tmp', site.file);
  site.image = image;
}

export function applyBrand(site) {
  restoreIcon(site);
  site.picture = site.image?.toDataURL();
  const win = site.window;
  if (win && !win.isDestroyed()) {
    const home = new URL(site.data.address);
    const current = URL.parse(pageOf(win).getURL());
    if (!current || current.origin === home.origin) {
      win.setTitle(site.data.name ? site.data.name + ' · ' + home.host : home.host);
    }
    if (process.platform !== 'darwin') {
      win.setIcon(site.image ?? book);
    }
    site.refreshBar?.();
  }
}

function changedPicture(site, look) {
  return look.picture !== undefined && look.picture !== site.version;
}
function publishName(data, look, background) {
  if (data.publicName && data.name === look.name && data.color === look.color) {
    return;
  }
  Object.assign(data, { name: look.name, color: look.color, publicName: true });
  background.store.remember();
  background.changed();
}

export async function refreshBrand(site, background, fetcher = fetch, convert = convertPicture) {
  site.refreshed = Date.now();
  const attempt = Symbol();
  site.refreshAttempt = attempt;
  const { window: win, data } = site;
  const current = () =>
    site.refreshAttempt === attempt && site.window === win && !win.isDestroyed();
  try {
    const look = await publicLook(data.address, fetcher);
    if (!look || !current()) {
      return;
    }
    publishName(data, look, background);
    if (!changedPicture(site, look)) {
      return;
    }
    if (look.picture === null) {
      saveIcon(site, null);
    } else {
      const png = await picturePNG(
        look.picture,
        fetcher,
        (type, bytes) => current() && convert(win.webContents, type, bytes),
      );
      if (!png || !current()) {
        return;
      }
      saveIcon(site, png);
    }
    site.version = look.picture;
    background.changed();
  } catch {
    // Offline, invalid or interrupted responses leave the last good icon intact.
  }
}

function macIdentity(name, image, makeMenu) {
  app.dock?.setIcon(image ?? book);
  if (app.name !== name) {
    const previous = Menu.getApplicationMenu();
    app.setName(name);
    const next = makeMenu();
    for (const id of ['calendar', 'today-and-next', 'course-notifications']) {
      next.getMenuItemById(id).enabled = previous.getMenuItemById(id).enabled;
    }
    Menu.setApplicationMenu(next);
  }
}

function removeIcon(removed) {
  if (removed?.file) {
    rmSync(removed.file, { force: true });
    rmSync(removed.iconFile, { force: true });
  }
}
let previousLinks;
function syncLinks(sites) {
  const signature = JSON.stringify(
    sites.map((site) => [site.data.partition, site.label(), site.picture]),
  );
  if (signature !== previousLinks) {
    shortcuts(app, sites, shell, process.execPath);
    previousLinks = signature;
  }
}
export function updateIdentity(background, makeMenu, removed) {
  const sites = background.addresses().map(background.find);
  sites.forEach(applyBrand);
  const active = background.active();
  const name = active?.label() ?? original;
  background.tray?.brand(name, active?.image);
  if (process.platform === 'darwin') {
    macIdentity(name, active?.image, makeMenu);
  }
  try {
    removeIcon(removed);
    if (installed) {
      syncLinks(sites);
    }
  } catch {
    // A read-only desktop must not prevent sign-in.
  }
}
