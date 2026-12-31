import console from 'node:console';
// Run with node packaging/shots.mjs from apps/desktop after installing Electron.
import { Buffer } from 'node:buffer';
/* global Response */
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { address, data, rows, site } from './shot-data.mjs';
import { name } from '../brand.mjs';

import { pageOf, visiblePage } from '../chrome/page.mjs';
import { titleBar } from '../chrome/frame.mjs';

const output = resolve(process.env.DESKTOP_EVIDENCE || 'dist/shots');
const file = (part) => join(import.meta.dirname, '..', part);
async function settle(page) {
  // Waiting for the event could miss it, and then never end.
  while (!page.getURL() || page.isLoading()) {
    await delay(50);
  }
  await page.executeJavaScript(`(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].filter(i=>i.src).map(i=>i.decode()));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  })()`);
  await delay(250);
}

async function capture(win, label) {
  // A window that was never shown is not painted, so a picture of it would wait forever.
  win.showInactive();
  await settle(win.webContents);
  const image = await win.webContents.capturePage();
  await writeFile(join(output, label + '.png'), image.toPNG());
}

async function waiting() {
  const { localWindow } = await import('../windows.mjs');
  const win = localWindow(name, undefined, {
    width: 500,
    height: 300,
    minWidth: 320,
    minHeight: 240,
    ...titleBar(),
  });
  await win.loadFile(file('waiting.html'));
  await capture(win, 'first-open');
  return win;
}

async function mainWindow({ nativeImage }) {
  const { siteWindow } = await import('../chrome/site.mjs');
  const { attachBar } = await import('../chrome/bar.mjs');
  const win = siteWindow({ data, partition: 'shots' }, undefined);
  Object.assign(site, { window: win });
  const page = pageOf(win);
  const sample = file('../web/public/entry/sample.html');
  await page.session.protocol.handle('https', async (request) => {
    const picture = request.url.endsWith('.webp');
    const { readFile } = await import('node:fs/promises');
    const body = await readFile(picture ? sample.replace('.html', '.webp') : sample);
    return new Response(new Uint8Array(body), {
      headers: { 'Content-Type': picture ? 'image/webp' : 'text/html' },
    });
  });
  await page.loadURL(address);
  await page.loadURL(address + 'learner');
  Object.assign(site, { phase: 'ready' });
  await attachBar(win, site, { addresses: () => [address] });
  visiblePage(win, true);
  win.showInactive();
  await settle(page);
  await wholeWindow(win, nativeImage, 'main');
  const { id } = data;
  Reflect.deleteProperty(data, 'id');
  await Reflect.get(site, 'refreshBar')();
  await wholeWindow(win, nativeImage, 'signed-out');
  Object.assign(data, { id });
  await Reflect.get(site, 'refreshBar')();
  return win;
}

async function wholeWindow(win, nativeImage, label) {
  const page = pageOf(win);
  await settle(win.webContents);
  const [width, height] = win.getContentSize();
  const top = await win.webContents.capturePage({ x: 0, y: 0, width, height: 48 });
  const body = await page.capturePage();
  const image = nativeImage.createFromBitmap(
    Buffer.concat([
      top.resize({ width, height: 48 }).toBitmap(),
      body.resize({ width, height: height - 48 }).toBitmap(),
    ]),
    { width, height },
  );
  await writeFile(join(output, label + '.png'), image.toPNG());
}

async function panels(electron, owner) {
  const { preferences } = await import('../background/preferences.mjs');
  const { today, registerPanels } = await import('../background/panels.mjs');
  electron.Menu.setApplicationMenu(
    electron.Menu.buildFromTemplate([
      { id: 'today-and-next', label: 'Today and next' },
      { id: 'course-notifications', label: 'Notifications' },
      { role: 'viewMenu' },
    ]),
  );
  registerPanels();
  const show = preferences({
    active: () => site,
    find: () => site,
    labels: () => [{ name, address }],
  });
  for (const pane of ['general', 'notifications', 'calendar', 'shortcut', 'sites']) {
    const win = show(pane);
    await capture(win, 'settings-' + pane);
  }
  today(site, undefined, owner);
  const popup = Reflect.get(site, 'today');
  await capture(popup, 'today-and-next');
  await popup.webContents.executeJavaScript("document.querySelector('.remind').click()");
  await capture(popup, 'remind-me');
  await notices(electron);
}
async function notices(electron) {
  const { notify } = await import('../background/notice.mjs');
  for (const [label, title] of [
    ['reminder', rows[0].title + ' is due today'],
    ['still-running', name + ' is still running'],
  ]) {
    const opening = once(electron.app, 'browser-window-created');
    const reminder = label === 'reminder';
    const location = process.platform === 'darwin' ? 'menu bar' : 'tray';
    const body = reminder ? name : 'Use the ' + location + ' icon to open it or quit.';
    const notice = notify(
      title,
      body,
      () => {},
      reminder ? { action: 'Continue', later: () => {} } : {},
    );
    const [, win] = await opening;
    await capture(win, label);
    notice.close();
  }
}

async function run() {
  const electron = await import('electron');
  const { app } = electron;
  app.enableSandbox();
  app.setName(name);
  if (process.platform === 'darwin') {
    app.setActivationPolicy('accessory');
  }
  await app.whenReady();
  await mkdir(output, { recursive: true });
  const { captureOffScreen } = await import('../windows.mjs');
  captureOffScreen();
  await waiting();
  await panels(electron, await mainWindow(electron));
  app.exit(0);
}

if (process.versions.electron) {
  run().catch(async (error) => {
    console.error(error);
    (await import('electron')).app.exit(1);
  });
} else {
  const { default: binary } = await import('electron');
  const profile = await mkdtemp(join(tmpdir(), 'desktop-shots-'));
  const result = spawnSync(
    String(binary),
    [
      import.meta.filename,
      '--user-data-dir=' + profile,
      '--disable-background-networking',
      '--force-device-scale-factor=1',
      // Windows stops painting windows it cannot see, and these are off screen.
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-renderer-backgrounding',
    ],
    { stdio: 'inherit' },
  );
  process.exitCode = result.status ?? 1;
}
