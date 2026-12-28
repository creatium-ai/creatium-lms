'use client';

import { useEffect, useRef, useState } from 'react';
import type { WebsiteLogo, WebsitePictures } from '@open-lms/contracts';
import { websiteChoice, websiteFile } from './site-choice';
import type { BrandDraft } from './use-brand';
import { suggestBrand, suggestPictures } from './website';
import { failureOf } from './copy';

const problems = {
  company_closed: failureOf('company_closed'),
  company_changed: failureOf('company_changed'),
  deactivated: failureOf('deactivated'),
  invalid: 'Check the website address and try again.',
  busy: 'Please wait a moment before trying again.',
  refused: 'Ask an administrator for permission to read website suggestions.',
  signed_out: 'Sign in again to look up a website.',
  failed: 'We could not read this website. Check the address, or add your logo below.',
};

interface Found extends WebsitePictures {
  colors: string[];
  errors: string[];
  addedLogo: boolean;
  addedIcon: boolean;
  previousIcon: BrandDraft['unsaved']['pictures']['icon'];
  previousLogo: BrandDraft['unsaved']['pictures']['logo'];
  main: string | null;
}

const failed = () => ({ kind: 'failed' }) as const;
async function search(address: string, signal: AbortSignal) {
  const [look, pictures] = await Promise.all([
    suggestBrand({ address }, signal).catch(failed),
    suggestPictures({ address }, signal).catch(failed),
  ]);
  const errors = [look, pictures].flatMap((answer) =>
    answer.kind === 'ready' ? [] : [problems[answer.kind]],
  );
  return {
    ...websiteChoice(look.kind === 'ready' ? look.value.brand : null),
    ...(pictures.kind === 'ready' ? pictures.value : { logos: [], photos: [] }),
    errors: [...new Set(errors)],
  };
}

function summary(found: Found, brand: BrandDraft): string {
  const { logo, icon } = brand.unsaved.pictures;
  const parts = [
    found.addedLogo && logo && logo !== found.previousLogo && 'logo',
    found.addedIcon && icon && icon !== found.previousIcon && 'tab icon',
    found.main === brand.unsaved.look?.mainColor && 'color',
  ].filter((part): part is string => typeof part === 'string');
  if (!parts.length) {
    return choices(found);
  }
  const what = new Intl.ListFormat('en-US').format(parts);
  return what.charAt(0).toUpperCase() + what.slice(1) + ' added';
}

function choices(found: Found) {
  if (found.colors.length) {
    return 'Choose a color';
  }
  if (found.photos.length) {
    return 'Photos found';
  }
  return found.errors.length || found.logos.length || found.icon ? '' : 'Nothing found.';
}

interface Turns {
  icon: number;
  logo: number;
  color: number;
}

async function lookup(
  address: string,
  draft: BrandDraft,
  edits: Turns,
  signal: AbortSignal,
): Promise<Found | undefined> {
  const before = { ...edits };
  const result = await search(address.trim(), signal);
  if (signal.aborted) {
    return;
  }
  async function suggest(kind: 'logo' | 'icon', picture: WebsiteLogo | undefined) {
    if (!picture || before[kind] !== edits[kind]) {
      return;
    }
    return draft.prepare(kind, websiteFile(picture));
  }
  const [preparedLogo, preparedIcon] = await Promise.all([
    suggest('logo', result.logos[0]),
    suggest('icon', result.icon),
  ]);
  if (signal.aborted) {
    return;
  }
  const logo = before.logo === edits.logo ? preparedLogo : undefined;
  const icon = before.icon === edits.icon ? preparedIcon : undefined;
  const invalid = [logo, icon].find((picture) => picture?.problem);
  const previousIcon = draft.unsaved.pictures.icon;
  const previousLogo = draft.unsaved.pictures.logo;
  const found = { ...result, previousIcon, previousLogo };
  if (invalid) {
    invalid.apply();
    return { ...found, main: null, addedLogo: false, addedIcon: false };
  }
  const main = before.color === edits.color ? result.main : null;
  if (main) {
    draft.suggestColor(main);
  }
  return { ...found, main, addedLogo: !!logo?.apply(), addedIcon: !!icon?.apply() };
}

function useRunning(setLoading: (loading: boolean) => void) {
  const running = useRef<AbortController | null>(null);
  useEffect(() => {
    const stop = () => running.current?.abort();
    const leave = () => {
      stop();
      setLoading(false);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      stop();
    };
  }, []);
  return running;
}

export type Website = ReturnType<typeof useWebsite>['site'];

/** Retire a lookup on edit or Undo. Keep independent turns for manual changes,
 * including a file chosen but still being decoded, or a color changed back. */
export function useWebsite(draft: BrandDraft) {
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Found>();
  const turns = useRef({ logo: 0, icon: 0, color: 0 });
  const running = useRunning(setLoading);
  function edit(value: string) {
    running.current?.abort();
    setAddress(value);
    setLoading(false);
    setFound(undefined);
  }
  const find = async () => {
    if (!address.trim()) {
      return;
    }
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setLoading(true);
    const result = await lookup(address, draft, turns.current, controller.signal);
    if (!result) {
      return;
    }
    running.current = null;
    setFound(result);
    setLoading(false);
  };
  const brand = manualDraft(
    draft,
    turns,
    () => edit(''),
    (kind) =>
      setFound((old) => old && { ...old, [kind === 'logo' ? 'addedLogo' : 'addedIcon']: false }),
  );
  return {
    brand,
    site: { address, edit, find, loading, found, summary: found ? summary(found, draft) : '' },
  };
}

function manualDraft(
  draft: BrandDraft,
  edits: React.RefObject<Turns>,
  clear: () => void,
  forget: (kind: 'logo' | 'icon') => void,
): BrandDraft {
  function manual(kind: string) {
    if (kind === 'logo' || kind === 'icon') {
      edits.current[kind]++;
      forget(kind);
    }
  }
  return {
    ...draft,
    setColor(value) {
      edits.current.color++;
      draft.setColor(value);
    },
    pick(kind, file) {
      manual(kind);
      return draft.pick(kind, file);
    },
    remove(kind) {
      manual(kind);
      draft.remove(kind);
    },
    undo() {
      clear();
      draft.undo();
    },
  };
}
