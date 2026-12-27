import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile, open } from 'node:fs/promises';
import { join } from 'node:path';
import { candidate, endpoint, newer } from './rules.mjs';

const MAX_METADATA = 16384;

async function* receive(url, limit) {
  const reply = await globalThis.fetch(url, {
    redirect: 'error',
    credentials: 'omit',
    signal: globalThis.AbortSignal.timeout(300000),
  });
  if (!reply.ok) {
    throw new Error('Update unavailable');
  }
  let bytes = 0;
  for await (const chunk of reply.body) {
    bytes += chunk.length;
    if (bytes > limit) {
      throw new Error('Oversized update');
    }
    yield chunk;
  }
}

async function metadata(config) {
  const pieces = [];
  for await (const chunk of receive(endpoint(config.base, 'release.json'), MAX_METADATA)) {
    pieces.push(chunk);
  }
  return Buffer.concat(pieces).toString('utf8');
}

export async function verifyFile(path, file) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(path, { end: file.bytes })) {
    bytes += chunk.length;
    hash.update(chunk);
  }
  if (bytes !== file.bytes || hash.digest('hex') !== file.sha256) {
    throw new Error('Update differs from signed release');
  }
}

async function download(url, target, file) {
  const temp = target + '.' + randomUUID();
  try {
    const handle = await open(temp, 'wx', 0o600);
    try {
      await handle.writeFile(receive(url, file.bytes));
    } finally {
      await handle.close();
    }
    await verifyFile(temp, file);
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}

async function readPending(pending, config, current) {
  try {
    if ((await stat(pending)).size > MAX_METADATA) {
      return null;
    }
    return candidate(await readFile(pending, 'utf8'), config, current);
  } catch {
    return null;
  }
}

async function savePending(pending, envelope) {
  const temp = pending + '.' + randomUUID();
  try {
    await writeFile(temp, envelope, { flag: 'wx', mode: 0o600 });
    await rename(temp, pending);
  } finally {
    await rm(temp, { force: true });
  }
}

async function cleanup(folder, pending, config, current, suffix) {
  const entries = await readdir(folder, { withFileTypes: true });
  const saved = await readPending(pending, config, current);
  if (!saved && entries.some((entry) => entry.name === 'pending.json')) {
    // Leave the cache intact if we cannot identify the pending installer.
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(suffix)) {
      continue;
    }
    const hash = entry.name.slice(0, -suffix.length);
    if (/^[0-9a-f]{64}$/.test(hash) && hash !== saved?.sha256) {
      await rm(join(folder, entry.name), { force: true }).catch(() => {});
    }
  }
}

export function updateCache({ config, current, folder, install, checkPublisher }) {
  const pending = join(folder, 'pending.json');
  const suffix = config.platform === 'windows' ? '.exe' : '.dmg';
  const location = (file) => join(folder, file.sha256 + suffix);

  async function stage() {
    const envelope = await metadata(config);
    const file = candidate(envelope, config, current);
    if (!file) {
      return null;
    }
    const saved = await readPending(pending, config, current);
    if (saved && !newer(file.version, saved.version)) {
      return null;
    }
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const path = location(file);
    await download(endpoint(config.base, file.name), path, file);
    await checkPublisher(path, file);
    await savePending(pending, envelope);
    if (saved && saved.sha256 !== file.sha256) {
      await rm(location(saved), { force: true });
    }
    return file.version;
  }

  async function applyPending() {
    const file = await readPending(pending, config, current);
    if (!file) {
      return false;
    }
    // A failed handoff must not cause a startup loop.
    await rm(pending);
    const path = location(file);
    await verifyFile(path, file);
    await checkPublisher(path, file);
    await install(path, file);
    return true;
  }
  return { stage, applyPending, cleanup: () => cleanup(folder, pending, config, current, suffix) };
}
