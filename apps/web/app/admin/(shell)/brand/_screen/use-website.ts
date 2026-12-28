'use client';

import { useRef, useState } from 'react';
import type { WebsitePictures } from '@open-lms/contracts';
import { websiteColors, websiteFile } from './site-choice';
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
  failed: 'We couldn’t read this website. Try again or choose your own colors and pictures below.',
};

interface Found extends WebsitePictures {
  colors: string[];
  errors: string[];
  addedLogo: boolean;
  addedColor: boolean;
}

const failed = () => ({ kind: 'failed' }) as const;
async function search(address: string) {
  const [look, pictures] = await Promise.all([
    suggestBrand({ address }).catch(failed),
    suggestPictures({ address }).catch(failed),
  ]);
  const errors = [look, pictures].flatMap((answer) =>
    answer.kind === 'ready' ? [] : [problems[answer.kind]],
  );
  return {
    colors: look.kind === 'ready' ? websiteColors(look.value.brand) : [],
    ...(pictures.kind === 'ready' ? pictures.value : { logos: [], photos: [] }),
    errors: [...new Set(errors)],
  };
}

function summary(found: Found, brand: BrandDraft): string {
  const logo = found.addedLogo && !!brand.unsaved.pictures.logo;
  const color = found.addedColor && found.colors.includes(brand.unsaved.look?.mainColor ?? '');
  if (!logo && !color) {
    return noDraft(found);
  }
  const single = logo ? 'Logo' : 'Colors';
  const what = logo && color ? 'Logo and colors' : single;
  return what + ' added. Not live until you publish.';
}

function noDraft(found: Found) {
  if (found.errors.length || found.colors.length || found.logos.length) {
    return '';
  }
  return found.photos.length ? 'Choose your own below.' : 'Nothing found. Choose your own below.';
}

interface Turns {
  search: number;
  logo: number;
  color: number;
}

async function lookup(
  address: string,
  draft: BrandDraft,
  edits: Turns,
): Promise<Found | undefined> {
  const turn = ++edits.search;
  const { logo, color } = edits;
  const current = () => turn === edits.search;
  const result = await search(address.trim());
  if (!current()) {
    return;
  }
  const first = result.logos[0];
  const main = result.colors[0];
  const addedColor = !!main && color === edits.color;
  if (addedColor) {
    draft.suggestColor(main);
  }
  const addedLogo = !!first && logo === edits.logo;
  if (addedLogo) {
    await draft.pick('logo', websiteFile(first), current);
  }
  if (!current()) {
    return;
  }
  return { ...result, addedColor, addedLogo: addedLogo && logo === edits.logo };
}

export type Website = ReturnType<typeof useWebsite>['site'];

/** Retire a lookup on edit or Undo. Keep independent turns for manual changes,
 * including a file chosen but still being decoded, or a color changed back. */
export function useWebsite(draft: BrandDraft) {
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Found>();
  const turns = useRef({ search: 0, logo: 0, color: 0 });
  function edit(value: string) {
    turns.current.search++;
    setAddress(value);
    setLoading(false);
    setFound(undefined);
  }
  const find = async () => {
    if (!address.trim() || loading) {
      return;
    }
    setLoading(true);
    const result = await lookup(address, draft, turns.current);
    if (!result) {
      return;
    }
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
