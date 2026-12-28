'use client';

import { useEffect, useRef, useState } from 'react';
import type { WebsitePictures } from '@open-lms/contracts';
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
  const { logo: picture } = brand.unsaved.pictures;
  const logo = found.addedLogo && picture && picture !== found.previousLogo;
  const color = found.main && found.main === brand.unsaved.look?.mainColor;
  if (logo) {
    return color ? 'Logo and color added' : 'Logo added';
  }
  if (color) {
    return 'Color added';
  }
  return choices(found);
}

function choices(found: Found) {
  if (found.colors.length) {
    return 'Choose a color';
  }
  if (found.photos.length) {
    return 'Photos found';
  }
  return found.errors.length || found.logos.length ? '' : 'Nothing found.';
}

interface Turns {
  logo: number;
  color: number;
}

async function lookup(
  address: string,
  draft: BrandDraft,
  edits: Turns,
  signal: AbortSignal,
): Promise<Found | undefined> {
  const { logo, color } = edits;
  const current = () => !signal.aborted;
  const result = await search(address.trim(), signal);
  if (!current()) {
    return;
  }
  const first = result.logos[0];
  const main = color === edits.color ? result.main : null;
  if (main) {
    draft.suggestColor(main);
  }
  const addedLogo = !!first && logo === edits.logo;
  if (addedLogo) {
    await draft.pick('logo', websiteFile(first), current);
  }
  if (!current()) {
    return;
  }
  return {
    ...result,
    main: color === edits.color ? main : null,
    addedLogo: addedLogo && logo === edits.logo,
    previousLogo: draft.unsaved.pictures.logo,
  };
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
  const turns = useRef({ logo: 0, color: 0 });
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
    () => setFound((old) => old && { ...old, addedLogo: false }),
  );
  return {
    brand,
    site: { address, edit, find, loading, found, summary: found ? summary(found, draft) : '' },
  };
}

function manualDraft(
  draft: BrandDraft,
  edits: React.RefObject<{ logo: number; color: number }>,
  clear: () => void,
  forgetLogo: () => void,
): BrandDraft {
  function manualLogo() {
    edits.current.logo++;
    forgetLogo();
  }
  return {
    ...draft,
    setColor(value) {
      edits.current.color++;
      draft.setColor(value);
    },
    pick(kind, file) {
      if (kind === 'logo') {
        manualLogo();
      }
      return draft.pick(kind, file);
    },
    remove(kind) {
      if (kind === 'logo') {
        manualLogo();
      }
      draft.remove(kind);
    },
    undo() {
      clear();
      draft.undo();
    },
  };
}
