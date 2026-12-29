import { useEffect, useRef } from 'react';
import { companyBase, publicLook, type Site } from './company';

async function getLook(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal,
  });
  if (
    response.status !== 200 ||
    response.url !== url ||
    response.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
    Number(response.headers.get('content-length')) > 16384
  ) {
    return;
  }
  return readBody(response);
}

async function readBody(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) {
    return;
  }
  const bytes = new Uint8Array(16384);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)));
    }
    if (offset + value.length > bytes.length) {
      await reader.cancel();
      return;
    }
    bytes.set(value, offset);
    offset += value.length;
  }
}

export function useLook(site: Site | null | undefined, save: (next: Site) => void) {
  const address = site?.address;
  const latest = useRef(site);
  latest.current = site;
  useEffect(() => {
    const base = address && companyBase(address);
    if (!base) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    void getLook(base + '/look', controller.signal)
      .then((raw) => {
        const current = latest.current;
        if (!current || controller.signal.aborted || current.address !== address) {
          return;
        }
        const next = publicLook(current, raw);
        if (current.name !== next.name || current.icon !== next.icon) {
          save(next);
        }
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [address]);
}
