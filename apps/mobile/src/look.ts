import type { Home } from './home.ts';
import { useEffect, useRef } from 'react';
import { companyBase, publicLook, type Site } from './company.ts';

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

export function useLook(home: Home | undefined, save: (next: Site) => void, fail: () => void) {
  const { site, entry, slot, attempt } = home ?? {};
  const address = site?.address;
  const latest = useRef(site);
  latest.current = site;
  useEffect(() => {
    const base = address && companyBase(address);
    if (!base) {
      return;
    }
    return lookup(base, () => latest.current, save, fail);
  }, [address, entry, slot, attempt]);
}

const changed = (last: Site, next: Site) =>
  last.name !== next.name || last.icon !== next.icon || last.color !== next.color;

export function lookup(
  base: string,
  site: () => Site | null | undefined,
  save: (next: Site) => void,
  fail: () => void,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
    fail();
  }, 5000);
  void getLook(base + '/look', controller.signal)
    .then((raw) => {
      const current = site();
      if (!current || controller.signal.aborted || companyBase(current.address) !== base) {
        return;
      }
      const next = publicLook(current, raw);
      if (!next.name) {
        fail();
      } else if (changed(current, next)) {
        save(next);
      }
    })
    .catch(() => {
      if (!controller.signal.aborted) {
        fail();
      }
    })
    .finally(() => clearTimeout(timer));
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
