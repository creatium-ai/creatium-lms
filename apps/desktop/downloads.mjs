import { pageOf } from './chrome/page.mjs';
import { Buffer } from 'node:buffer';
import path from 'node:path';
import { URL } from 'node:url';
import { webUrl } from './address.mjs';

const secured = new WeakSet();
const windows = new WeakMap();
const failed = 'Could not save the file.';
const canceled = 'Download canceled.';
const program =
  /\.(?:app|bat|cmd|com|command|cpl|exe|hta|js|lnk|msi|ps1|reg|scf|scr|sh|url|vbs|wsf)$/i;

export function suggestedName(filename) {
  const name = path.win32
    .basename(filename.normalize('NFKC'))
    .replace(/[^\p{L}\p{M}\p{N} ._()-]/gu, '_')
    .replace(/^[. ]+|[. ]+$/g, '');
  const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d) *(?:\.|$)/i;
  if (program.test(name)) {
    return 'download.bin';
  }
  if (!name || reserved.test(name) || Buffer.byteLength(name) > 180) {
    const extension = path.extname(name);
    return 'download' + (extension.length <= 16 ? extension : '');
  }
  return name;
}

function belongsToSite(page, item, origin) {
  function inside(value) {
    if (value.startsWith('blob:')) {
      return URL.parse(value)?.origin === origin;
    }
    return webUrl(value)?.origin === origin;
  }
  return (
    page.mainFrame.origin === origin &&
    item.getInitiatorOrigin() === origin &&
    inside(item.getURL()) &&
    item.getURLChain().every(inside)
  );
}

function saveFile(win, dialog, notice) {
  let busy = false;
  return (event, item) => {
    if (busy) {
      event.preventDefault();
      return notice('A download is already in progress.');
    }
    busy = true;
    try {
      // Electron accepts a save path only during will-download.
      const defaultPath = suggestedName(item.getFilename());
      const file = dialog.showSaveDialogSync(win, { defaultPath });
      if (!file || win.isDestroyed()) {
        busy = false;
        event.preventDefault();
        return notice(canceled);
      }
      item.setSavePath(file);
    } catch {
      busy = false;
      event.preventDefault();
      return notice(failed);
    }
    let interrupted = false;
    item.on('updated', (_event, state) => {
      if (state === 'interrupted') {
        interrupted = true;
        item.cancel();
      }
    });
    item.once('done', (_event, state) => {
      busy = false;
      if (state !== 'completed') {
        notice(state === 'cancelled' && !interrupted ? canceled : failed);
      }
    });
  };
}

function download(event, item, page) {
  const site = windows.get(page);
  if (!site || site.win.isDestroyed()) {
    return event.preventDefault();
  }
  if (!item.hasUserGesture()) {
    event.preventDefault();
    return site.notice('Start the download from the page.');
  }
  const origin = site.origin ?? webUrl(page.mainFrame.origin)?.origin;
  if (!origin || !belongsToSite(page, item, origin)) {
    event.preventDefault();
    return site.notice('Only files from this LMS can be saved.');
  }
  site.save(event, item);
}

export function handleDownloads(win, address, dialog) {
  const page = pageOf(win);
  const { session } = page;
  if (!secured.has(session)) {
    session.on('will-download', download);
    secured.add(session);
  }
  if (address) {
    register(win, dialog, new URL(address).origin);
    page.on('did-create-window', (child) => register(child, dialog));
  }
}

function register(win, dialog, origin) {
  const notice = (message) => {
    if (!win.isDestroyed()) {
      void dialog.showMessageBox(win, { type: 'info', message });
    }
  };
  windows.set(pageOf(win), { win, origin, notice, save: saveFile(win, dialog, notice) });
}
