// Shared by the download route (Node) and the desktop main process.
import { Buffer, isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { URL } from 'node:url';
import { siteAddress } from './desktop-address.mjs';

function safePath(path) {
  try {
    return !path.split('/').some((part) => {
      const decoded = decodeURIComponent(part);
      return /^\.\.?$|[/\\%?#@]|\p{C}/u.test(decoded);
    });
  } catch {
    return false;
  }
}

function plainHost(url, authority) {
  const standard = url.protocol === 'https:' ? ':443' : ':80';
  return (
    (authority === url.host || authority === url.hostname + standard) &&
    !url.hostname.endsWith('.') &&
    !/(^|\.)xn--/.test(url.hostname)
  );
}

function explicitHome(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\]|\p{C}/u.test(value)) {
    return;
  }
  return /^https?:\/\/([^/]+)(.*)$/i.exec(value);
}
// Reject ambiguous spellings before URL parsing can silently remove them.
export function setupAddress(value, local = false) {
  const parts = explicitHome(value);
  if (!parts || !safePath(parts[2]) || parts[2].includes('//')) {
    return null;
  }
  const address = siteAddress(value);
  if (!address || address.length > 2048 || !plainHost(new URL(address), parts[1].toLowerCase())) {
    return null;
  }
  return permitted(address, local) ? address : null;
}
function permitted(address, local) {
  const { protocol, hostname } = new URL(address);
  return (
    local || (protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(hostname))
  );
}

// A transcription check, not proof of who supplied a file.
function check(token) {
  return createHash('sha256').update(token).digest('hex').slice(0, 12);
}

export function downloadName(company, home, extension) {
  const address = setupAddress(home);
  if (!address || !['exe', 'dmg'].includes(extension) || typeof company !== 'string') {
    return null;
  }
  const slug =
    company
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .slice(0, 40)
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'LMS';
  const token = 'lms1.' + Buffer.from(address).toString('base64url');
  const file = slug + '-' + token + '.' + check(token) + '.' + extension;
  return file.length <= 240 ? file : null;
}

export function downloadAddress(file, extension) {
  if (typeof file !== 'string' || file.length > 255) {
    return null;
  }
  const match =
    /^([a-zA-Z0-9-]{1,40})-(lms1\.([a-zA-Z0-9_-]+))\.([a-f0-9]{12})(?: ?\([1-9]\d{0,4}\)| copy)?\.(exe|dmg)$/.exec(
      file,
    );
  if (!match || match[5] !== extension || check(match[2]) !== match[4]) {
    return null;
  }
  if (/^-|-$|--/.test(match[1])) {
    return null;
  }
  const bytes = Buffer.from(match[3], 'base64url');
  if (!isUtf8(bytes) || bytes.toString('base64url') !== match[3]) {
    return null;
  }
  const home = bytes.toString();
  return setupAddress(home) === home ? home : null;
}
