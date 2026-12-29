// Mobile counterpart of contracts/desktop.mjs. Expo supplies a WHATWG URL,
// while the shared module also imports Node's crypto, buffer and URL APIs.
export function webUrl(value: string) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]|\p{C}/u.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.hostname.startsWith('.') ||
      url.hostname.includes('..')
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function safePath(path: string) {
  try {
    return (
      !path.includes('//') &&
      path.split('/').every((part) => {
        const decoded = decodeURIComponent(part);
        return !/^\.\.?$|[/\\%?#@]|\p{C}/u.test(decoded);
      })
    );
  } catch {
    return false;
  }
}

function plainHost(url: URL, authority: string) {
  return (
    (authority === url.host || authority === url.hostname + ':443') &&
    !url.hostname.endsWith('.') &&
    !/(^|\.)xn--/.test(url.hostname) &&
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  );
}

export function setupAddress(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048 || /[?#@]/.test(value)) {
    return null;
  }
  const parts = /^https:\/\/([^/]+)(.*)$/i.exec(value);
  if (!parts || !safePath(parts[2])) {
    return null;
  }
  const url = webUrl(value);
  return url && url.href.length <= 2048 && plainHost(url, parts[1].toLowerCase()) ? url.href : null;
}

export function setupLink(raw: string | null) {
  if (!raw || raw.length > 8192 || !/^yourlms:\/\/setup\?site=[^#&\s\\]+$/.test(raw)) {
    return null;
  }
  try {
    return setupAddress(decodeURIComponent(raw.slice(raw.indexOf('=') + 1).replace(/\+/g, ' ')));
  } catch {
    return null;
  }
}

export function scanAddress(value: string) {
  return setupLink(value) ?? setupAddress(value);
}

export function setupChoice(saved: string | undefined, address: string | null) {
  if (!address || saved === address) {
    return 'keep';
  }
  return saved ? 'confirm' : 'open';
}

export async function accept(
  raw: string | null | undefined,
  saved: string | undefined,
  ask: (address: string) => Promise<boolean>,
) {
  const address = setupLink(raw ?? null);
  const choice = setupChoice(saved, address);
  if (!address || choice === 'keep') {
    return;
  }
  if (choice === 'open' || (await ask(address))) {
    return address;
  }
}
