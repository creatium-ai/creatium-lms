import { execFile } from 'node:child_process';
import { readFileSync, statSync, unlinkSync } from 'node:fs';
import { win32, posix } from 'node:path';
import { promisify } from 'node:util';
import { URL } from 'node:url';
import { downloadAddress, setupAddress } from '../../packages/contracts/desktop.mjs';

export function setupLink(raw, local = false) {
  if (
    typeof raw !== 'string' ||
    raw.length > 8192 ||
    !/^yourlms:\/\/setup\?site=[^#&\s\\]+$/.test(raw)
  ) {
    return null;
  }
  const url = URL.parse(raw);
  return setupAddress(url?.searchParams.get('site'), local);
}

export async function confirmSetup(address, ask, connect) {
  const { response } = await ask({
    type: 'question',
    message: 'Open this LMS?',
    detail: new URL(address).host + '\n\n' + address,
    buttons: ['Cancel', 'Open'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (response === 1) {
    await connect(address);
  }
  return response === 1;
}

export function shortcut(args = []) {
  return args.find((arg) => /^--lms-id=/i.test(arg));
}

export function windowsHome(executable, portable, take = readInstaller) {
  if (portable) {
    if (
      typeof portable !== 'string' ||
      portable.length > 32767 ||
      /(^|[\\/])\.{1,2}([\\/]|$)/.test(portable)
    ) {
      return null;
    }
    return downloadAddress(win32.basename(portable), 'exe');
  }
  try {
    return downloadAddress(take(installerFile(executable)), 'exe');
  } catch {
    return null;
  }
}

function installerFile(executable) {
  return win32.join(win32.dirname(executable), 'lms-install.txt');
}

export function windowsLaunch(executable, portable) {
  const address = windowsHome(executable, portable);
  if (!address || portable) {
    return address;
  }
  return {
    address,
    used() {
      try {
        if (windowsHome(executable, undefined) === address) {
          unlinkSync(installerFile(executable));
        }
      } catch {
        // The installer file may already be gone.
      }
    },
  };
}

function readInstaller(file) {
  const info = statSync(file);
  if (!info.isFile() || info.size > 510 || info.size % 2) {
    return null;
  }
  return readFileSync(file, 'utf16le');
}

// hdiutil emits XML. Keep the dictionary boundaries so that a mount can never
// borrow an image path from a different disk. Ignore data, dates and numbers.
function disks(xml) {
  const stack = [];
  for (const [tag, type, text] of xml.matchAll(
    /<\/?(?:array|dict)>|<(key|string)>([^<]*)<\/\1>/g,
  )) {
    if (tag.startsWith('</')) {
      stack.pop();
    } else if (!type) {
      const entry = tag === '<array>' ? [] : Object.create(null);
      const parent = stack.at(-1);
      if (parent) {
        put(parent, entry);
      }
      stack.push({ entry, key: undefined });
    } else if (type === 'key') {
      stack.at(-1).key = text;
    } else {
      put(stack.at(-1), text.replaceAll('&amp;', '&'));
    }
    if (stack.length === 1 && stack[0].entry.images && tag === '</array>') {
      return stack[0].entry.images;
    }
  }
  return [];
}

function put(parent, value) {
  if (Array.isArray(parent.entry)) {
    parent.entry.push(value);
  } else {
    parent.entry[parent.key] = value;
    parent.key = undefined;
  }
}

/** @param {(file:string,args:string[],options:object)=>Promise<{stdout:string}>} [run] */
export async function macHome(executable, run = promisify(execFile)) {
  const volume = /^\/Volumes\/([^/]+)\//.exec(executable)?.[1];
  if (!volume || posix.normalize(executable) !== executable) {
    return null;
  }
  try {
    const { stdout } = await run('/usr/bin/hdiutil', ['info', '-plist'], {
      timeout: 2000,
      maxBuffer: 1024 * 1024,
      encoding: 'utf8',
    });
    const matches = disks(stdout).filter((disk) =>
      disk['system-entities']?.some((device) => device['mount-point'] === '/Volumes/' + volume),
    );
    if (matches.length === 1) {
      const path = matches[0]['image-path'];
      if (posix.isAbsolute(path) && posix.normalize(path) === path) {
        return downloadAddress(posix.basename(path), 'dmg');
      }
    }
  } catch {
    // A copied app or an unavailable disk image can still accept a setup link.
  }
  return null;
}

function mountedMac({ platform, checkedDisk, saved }) {
  return platform === 'darwin' && !saved && !checkedDisk;
}

export async function initialHome(options, mac = macHome, windows = windowsLaunch) {
  const { packaged, platform, saved, executable, portable, build, environment } = options;
  if (shortcut(options.args)) {
    return null;
  }

  if (!packaged) {
    return setupAddress(environment, true);
  }
  const fallback = saved ? null : setupAddress(build, true);
  if (platform === 'win32') {
    return windows(executable, portable) ?? fallback;
  }
  if (mountedMac(options)) {
    return (await mac(executable)) ?? fallback;
  }
  return fallback;
}
