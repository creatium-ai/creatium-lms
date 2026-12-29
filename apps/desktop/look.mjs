/* global AbortSignal */
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import { cleanName } from './site-name.mjs';
import { sharedHome, validId } from './background/company.mjs';

const max = 600 * 1024;

async function get(url, limit, fetcher) {
  const response = await fetcher(url, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status !== 200 || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Unavailable');
  }
  const chunks = [];
  let length = 0;
  for await (const bytes of response.body) {
    length += bytes.length;
    if (length > limit) {
      throw new Error('Too large');
    }
    chunks.push(bytes);
  }
  return {
    bytes: Buffer.concat(chunks),
    type: response.headers.get('content-type')?.split(';')[0].trim().toLowerCase(),
  };
}

export function isColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function pictureUrl(raw, base, origin) {
  const prefix = base + '/icon?v=';
  const version =
    typeof raw.icon === 'string' && raw.icon.startsWith(prefix) && raw.icon.slice(prefix.length);
  return validId(version) ? origin + prefix + version : undefined;
}
// Derive the endpoint from the exact home. Never fetch a supplied URL.
export async function publicLook(address, fetcher) {
  const { origin, pathname } = new URL(address);
  const slug = /^\/([a-z0-9-]{3,40})\/?$/.exec(pathname)?.[1];
  if (!slug || sharedHome(pathname)) {
    return;
  }
  const base = '/learner-api/companies/' + slug;
  const { bytes, type } = await get(origin + base + '/look', 16384, fetcher);
  if (type !== 'application/json') {
    return;
  }
  const raw = JSON.parse(bytes.toString());
  const name = cleanName(raw?.name);
  if (!name) {
    return;
  }
  const color = isColor(raw.colors?.main) ? raw.colors.main : undefined;
  return { name, color, picture: raw.icon === null ? null : pictureUrl(raw, base, origin) };
}

function jpeg(bytes) {
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 255) {
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2) {
      break;
    }
    if ([192, 193, 194].includes(marker)) {
      return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    }
    at += length + 2;
  }
  return [];
}

function webp(bytes) {
  switch (bytes.toString('ascii', 12, 16)) {
    case 'VP8X':
      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    case 'VP8L': {
      const size = bytes.readUInt32LE(21);
      return [(size & 16383) + 1, ((size >>> 14) & 16383) + 1];
    }
    case 'VP8 ':
      return [bytes.readUInt16LE(26) & 16383, bytes.readUInt16LE(28) & 16383];
    default:
      return [];
  }
}

function dimensions(type, bytes) {
  if (
    type === 'image/png' &&
    bytes.toString('hex', 0, 8) === '89504e470d0a1a0a' &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  ) {
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (type === 'image/jpeg' && bytes.readUInt16BE(0) === 65496) {
    return jpeg(bytes);
  }
  if (
    type === 'image/webp' &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return webp(bytes);
  }
  return [];
}

export function safePicture(type, bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 30 || bytes.length > max) {
    return false;
  }
  const [w, h] = dimensions(type, bytes);
  return w > 0 && h > 0 && w <= 256 && h <= 256;
}

export async function picturePNG(url, fetcher, convert) {
  const { type, bytes } = await get(url, max, fetcher);
  if (!safePicture(type, bytes)) {
    return;
  }
  const png = await convert(type, bytes);
  if (safePicture('image/png', png)) {
    return png;
  }
}
