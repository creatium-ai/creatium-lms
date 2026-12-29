import { Buffer } from 'node:buffer';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const suffix = ' (Your LMS Test).lnk';
const appUserModelId = 'org.openlms.yourlms.test';

// Windows shell links require an ICO container. The single frame is our PNG.
export function ico(png, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = size.width % 256;
  header[7] = size.height % 256;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

export function linkName(name) {
  return (
    name
      .replace(/[^\p{L}\p{N} _.-]/gu, '')
      .replace(/\s+/g, ' ')
      .replace(/^[ .]+|[ .]+$/g, '')
      .slice(0, 60) || 'LMS'
  );
}

function owned(file, shell, exe) {
  try {
    const link = shell.readShortcutLink(file);
    return link.target.toLowerCase() === exe.toLowerCase() && link;
  } catch {
    return false;
  }
}

function clean(folder, shell, exe, keep) {
  for (const entry of readdirSync(folder)) {
    if (!entry.endsWith(suffix) || keep.has(entry)) {
      continue;
    }
    const file = join(folder, entry);
    if (owned(file, shell, exe)?.args?.startsWith('--lms-id=')) {
      rmSync(file);
    }
  }
}

function taken(file, shell, exe, args) {
  return existsSync(file) && owned(file, shell, exe)?.args !== args;
}
function install(folder, sites, shell, exe) {
  const keep = new Set();
  for (const site of sites) {
    const args = '--lms-id=' + site.data.partition;
    let entry = linkName(site.label()) + suffix;
    let file = join(folder, entry);
    if (taken(file, shell, exe, args)) {
      entry = linkName(site.label()) + ' ' + site.data.partition.slice(0, 8) + suffix;
      file = join(folder, entry);
    }
    if (taken(file, shell, exe, args)) {
      continue;
    }
    const icon = site.image ? site.iconFile : exe;
    if (
      !shell.writeShortcutLink(file, 'create', {
        target: exe,
        args,
        icon,
        iconIndex: 0,
        appUserModelId,
      })
    ) {
      return;
    }
    keep.add(entry);
  }
  if (keep.size === sites.length) {
    clean(folder, shell, exe, keep);
    const generic = join(folder, 'Your LMS Test.lnk');
    if (owned(generic, shell, exe)) {
      rmSync(generic);
    }
  }
}

export function shortcuts(app, sites, shell, exe) {
  if (!sites.length) {
    return;
  }
  for (const site of sites) {
    if (site.image) {
      writeFileSync(site.iconFile, ico(site.image.toPNG(), site.image.getSize()));
    } else if (site.iconFile) {
      rmSync(site.iconFile, { force: true });
    }
  }
  const programs = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  for (const folder of [programs, app.getPath('desktop')]) {
    if (existsSync(folder)) {
      install(folder, sites, shell, exe);
    }
  }
}
