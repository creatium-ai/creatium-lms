'use client';

import { useEffect, useRef, useState } from 'react';
import type { BrandLook, WebsiteLogo, WebsitePictures } from '@open-lms/contracts';
import { usableSecond, websiteChoice, websiteFile } from './site-choice';
import type { BrandDraft } from './use-brand';
import { suggestBrand, suggestPictures } from './website';
import { withSecond } from './palettes';
import { summary, type Found } from './website-summary';
import { manualDraft, newTurns, startLookup, type Turns } from './website-edits';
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
    failed: errors.length === 2,
    errors: [...new Set(errors)],
  };
}

type WebsiteColors = ReturnType<typeof websiteChoice>;

function suggestedColors(result: WebsiteColors, draft: BrandDraft, edits: Turns) {
  const added: Partial<BrandLook> = {};
  if (!result.look) {
    return added;
  }
  if (!edits.mainColor) {
    added.mainColor = result.look.mainColor;
  }
  const second = result.second && result.look.accentColor;
  const main = added.mainColor ?? edits.main ?? draft.look.mainColor;
  if (!edits.accentColor && second && usableSecond(main, second)) {
    added.accentColor = withSecond(main, second).accentColor;
  }
  return added;
}

function applyColors(result: WebsiteColors, draft: BrandDraft, edits: Turns) {
  const previous = edits.colors;
  const next = suggestedColors(result, draft, edits);
  edits.colors = next;
  const changes: Partial<BrandLook> = {};
  for (const key of ['mainColor', 'accentColor'] as const) {
    const color = next[key];
    if (color && color !== draft.look[key]) {
      changes[key] = color;
    } else if (!color && previous?.[key]) {
      changes[key] = draft.liveLook[key];
    }
  }
  if (Object.keys(changes).length) {
    draft.suggestLook(changes);
  }
  return next;
}

type Prepared = Awaited<ReturnType<BrandDraft['prepare']>>;

function applyPictures(draft: BrandDraft, edits: Turns, logo?: Prepared, icon?: Prepared) {
  const pictures: NonNullable<Turns['pictures']> = (edits.pictures ??= {});
  function apply(kind: 'logo' | 'icon', picture?: Prepared) {
    if (kind === 'logo' && edits.pendingLogo) {
      return false;
    }
    if (!picture && pictures[kind]) {
      draft.discardPicture(kind);
    }
    pictures[kind] = !!picture?.apply();
    return pictures[kind];
  }
  return { addedLogo: apply('logo', logo), addedIcon: apply('icon', icon) };
}

function preparePictures(
  draft: BrandDraft,
  result: WebsitePictures,
  edits: Turns,
  before: ReturnType<typeof startLookup>,
) {
  async function suggest(kind: 'logo' | 'icon', picture: WebsiteLogo | undefined) {
    if (!picture || before[kind] !== edits[kind]) {
      return;
    }
    return draft.prepare(kind, websiteFile(picture));
  }
  return Promise.all([
    suggest('logo', edits.pendingLogo ? undefined : result.logos[0]),
    suggest('icon', result.icon),
  ]);
}

async function lookup(
  address: string,
  draft: BrandDraft,
  edits: Turns,
  signal: AbortSignal,
  setup: boolean,
): Promise<Found | undefined> {
  const before = startLookup(draft, edits, setup);
  const result = await search(address.trim(), signal);
  if (signal.aborted) {
    return;
  }
  const [preparedLogo, preparedIcon] = await preparePictures(draft, result, edits, before);
  if (signal.aborted) {
    return;
  }
  const logo = before.logo === edits.logo ? preparedLogo : undefined;
  const icon = before.icon === edits.icon ? preparedIcon : undefined;
  const invalid = [logo, icon].find((picture) => picture?.problem);
  const found = { ...result, ...(setup && { photos: [], colors: [] }) };
  if (invalid || result.failed) {
    invalid?.apply();
    return { ...found, added: {}, addedLogo: false, addedIcon: false };
  }
  const added = applyColors(result, draft, edits);
  return { ...found, setup, added, ...applyPictures(draft, edits, logo, icon) };
}

function useRunning(setLoading: (loading: boolean) => void) {
  const running = useRef<AbortController | null>(null);
  const stop = () => {
    running.current?.abort();
    setLoading(false);
  };
  useEffect(() => {
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      running.current?.abort();
    };
  }, []);
  return { running, stop };
}

export type Website = ReturnType<typeof useWebsite>['site'];

/** Retire a lookup on edit or Undo. Keep independent turns for manual changes,
 * including a file chosen but still being decoded, or a color changed back. */
export function useWebsite(draft: BrandDraft, setupEdits?: React.RefObject<Turns>) {
  const setup = setupEdits !== undefined;
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Found>();
  const localEdits = useRef(newTurns());
  const turns = setupEdits ?? localEdits;
  const { running, stop } = useRunning(setLoading);
  function edit(value: string) {
    stop();
    setAddress(value);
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
    const result = await lookup(address, draft, turns.current, controller.signal, setup);
    if (!result || controller.signal.aborted) {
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
  const detail = found ? summary(found, draft) : '';
  return { brand, site: { setup, address, edit, find, stop, loading, found, summary: detail } };
}
