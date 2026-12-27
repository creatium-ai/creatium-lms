import { createPublicKey, verify } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';

const stable = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

export function newer(offered, current) {
  if (![offered, current].every((value) => typeof value === 'string' && stable.test(value))) {
    return false;
  }
  const previous = current.split('.').map(Number);
  const change = offered.split('.').map((value, i) => Number(value) - previous[i]);
  return (change.find((part) => part !== 0) ?? 0) > 0;
}

function validFileSize(bytes) {
  return Number.isSafeInteger(bytes) && bytes >= 1 && bytes <= 1024 ** 3;
}

function selectFile(file, platform) {
  const validName =
    typeof file?.name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,149}$/.test(file.name);
  const validSize = validFileSize(file?.bytes);
  const suffix = platform === 'windows' ? '.exe' : '.dmg';
  if (
    !validName ||
    !file.name.endsWith(suffix) ||
    !validSize ||
    !/^[0-9a-f]{64}$/.test(file.sha256)
  ) {
    throw new Error('Invalid update file');
  }
  return { name: file.name, bytes: file.bytes, sha256: file.sha256 };
}

// Only accept release metadata authenticated by the authority pinned in this
// installation. Neither a site nor the feed can select the verification key.
export function candidate(envelope, config, current) {
  const { payload, signature } = JSON.parse(envelope);
  const key = createPublicKey({
    key: Buffer.from(config.publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  });
  const raw = Buffer.from(payload, 'base64');
  if (
    key.asymmetricKeyType !== 'ed25519' ||
    !verify(null, raw, key, Buffer.from(signature, 'base64'))
  ) {
    throw new Error('Update signature rejected');
  }
  const manifest = JSON.parse(raw.toString('utf8'));
  if (!newer(manifest.version, current)) {
    return null;
  }
  const file = selectFile(manifest[config.platform], config.platform);
  return { ...file, version: manifest.version };
}

export function endpoint(base, name) {
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid release source');
  }
  return new URL(name, url.href.replace(/\/$/, '') + '/');
}

export const DAY = 86400000;
export async function startUpdates(service) {
  if (!service) {
    return false;
  }
  try {
    if (await service.applyPending()) {
      return true;
    }
  } catch {
    // A damaged cache, offline mirror or refused installer must never block launch.
  }
  let busy = false;
  const check = async () => {
    if (busy) {
      return;
    }
    busy = true;
    try {
      const version = await service.stage();
      if (version && (await service.restartNow(version))) {
        await service.applyPending();
      }
    } catch {
      // Remain on this version and retry at the next check.
    } finally {
      busy = false;
    }
  };
  service.every(DAY, check);
  void check();
  return false;
}
