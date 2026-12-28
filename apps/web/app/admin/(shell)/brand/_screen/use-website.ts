'use client';

import { useRef, useState } from 'react';
import type { WebsiteLogo, WebsitePictures } from '@open-lms/contracts';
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
  addedIcon: boolean;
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
  const icon = found.addedIcon && !!brand.unsaved.pictures.icon;
  const parts = [logo && 'logo', icon && 'tab icon', color && 'colors'].filter(
    (part): part is string => typeof part === 'string',
  );
  if (!parts.length) {
    return noDraft(found);
  }
  const what = new Intl.ListFormat('en').format(parts);
  return what.charAt(0).toUpperCase() + what.slice(1) + ' added. Not live until you publish.';
}

function noDraft(found: Found) {
  if (found.errors.length || found.colors.length || found.logos.length || found.icon) {
    return '';
  }
  return found.photos.length ? 'Choose your own below.' : 'Nothing found. Choose your own below.';
}

interface Turns {
  search: number;
  icon: number;
  logo: number;
  color: number;
}

async function lookup(
  address: string,
  draft: BrandDraft,
  edits: Turns,
): Promise<Found | undefined> {
  const turn = ++edits.search;
  const before = { ...edits };
  const current = () => turn === edits.search;
  const result = await search(address.trim());
  if (!current()) {
    return;
  }
  const main = result.colors[0];
  const addedColor = !!main && before.color === edits.color;
  if (addedColor) {
    draft.suggestColor(main);
  }
  async function suggest(kind: 'logo' | 'icon', picture: WebsiteLogo | undefined) {
    if (!picture || before[kind] !== edits[kind]) {
      return false;
    }
    await draft.pick(kind, websiteFile(picture), current);
    return true;
  }
  const [addedLogo, addedIcon] = await Promise.all([
    suggest('logo', result.logos[0]),
    suggest('icon', result.icon),
  ]);
  if (!current()) {
    return;
  }
  return {
    ...result,
    addedColor,
    addedIcon: addedIcon && before.icon === edits.icon,
    addedLogo: addedLogo && before.logo === edits.logo,
  };
}

export type Website = ReturnType<typeof useWebsite>['site'];

/** Retire a lookup on edit or Undo. Keep independent turns for manual changes,
 * including a file chosen but still being decoded, or a color changed back. */
export function useWebsite(draft: BrandDraft) {
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Found>();
  const turns = useRef({ search: 0, logo: 0, icon: 0, color: 0 });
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
