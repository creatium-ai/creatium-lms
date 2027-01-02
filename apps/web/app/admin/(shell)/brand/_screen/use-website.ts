'use client';

import { useEffect, useRef, useState } from 'react';
import type { BrandLook, WebsiteLogo, WebsitePictures } from '@open-lms/contracts';
import { usableSecond, websiteChoice, websiteFile } from './site-choice';
import { useAutoRead } from './use-auto-read';
import type { BrandDraft } from './use-brand';
import { suggestBrand, suggestPictures } from './website';
import { withSecond } from './palettes';
import { summary, type Found } from './website-summary';
import { manualDraft, newTurns, startLookup, type Turns } from './website-edits';
import { WEBSITE_PROBLEMS } from './copy';

const failed = () => ({ kind: 'failed' }) as const;
async function search(address: string, signal: AbortSignal) {
  const [look, pictures] = await Promise.all([
    suggestBrand({ address }, signal).catch(failed),
    suggestPictures({ address }, signal).catch(failed),
  ]);
  const errors = [look, pictures].flatMap((answer) =>
    answer.kind === 'ready' ? [] : [WEBSITE_PROBLEMS[answer.kind]],
  );
  return {
    ...websiteChoice(look.kind === 'ready' ? look.value.brand : null),
    ...(pictures.kind === 'ready' ? pictures.value : { logos: [], photos: [] }),
    colorsReady: look.kind === 'ready',
    picturesReady: pictures.kind === 'ready',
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
  const changes = { ...next };
  const withdrawn: (keyof BrandLook)[] = [];
  for (const key of ['mainColor', 'accentColor'] as const) {
    if (!next[key] && previous?.[key]) {
      changes[key] = draft.getLiveLook()[key];
      withdrawn.push(key);
    }
  }
  if (Object.keys(changes).length) {
    draft.suggestLook(changes, withdrawn);
  }
  return next;
}

type Prepared = Awaited<ReturnType<BrandDraft['prepare']>>;

function applyPictures(draft: BrandDraft, edits: Turns, logo?: Prepared, icon?: Prepared) {
  const pictures: NonNullable<Turns['pictures']> = (edits.pictures ??= {});
  function apply(kind: 'logo' | 'icon', picture?: Prepared) {
    if (!picture && pictures[kind]) {
      if (draft.isReading(kind)) {
        return false;
      }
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
    if (!picture || before[kind] !== edits[kind] || (kind === 'logo' && draft.isReading(kind))) {
      return;
    }
    return draft.prepare(kind, websiteFile(picture));
  }
  return Promise.all([suggest('logo', result.logos[0]), suggest('icon', result.icon)]);
}

async function lookup(
  address: string,
  draft: BrandDraft,
  edits: Turns,
  signal: AbortSignal,
  setup: boolean,
): Promise<Found | undefined> {
  const before = startLookup(draft, edits, setup);
  const { colorsReady, picturesReady, ...result } = await search(address.trim(), signal);
  if (signal.aborted) {
    return;
  }
  const [preparedLogo, preparedIcon] = await preparePictures(draft, result, edits, before);
  if (signal.aborted) {
    return;
  }
  const current = (kind: 'logo' | 'icon', picture?: Prepared) =>
    picture && before[kind] === edits[kind] && !draft.isReading(kind) ? picture : undefined;
  const logo = current('logo', preparedLogo);
  const icon = current('icon', preparedIcon);
  const invalid = [logo, icon].find((picture) => picture?.problem);
  const found = { ...result, ...(setup && { photos: [], colors: [] }) };
  if (invalid) {
    invalid.apply();
    return { ...found, added: {}, addedLogo: false, addedIcon: false };
  }
  const added = colorsReady ? applyColors(result, draft, edits) : {};
  const pictures = picturesReady
    ? applyPictures(draft, edits, logo, icon)
    : { addedLogo: false, addedIcon: false };
  return { ...found, setup, added, ...pictures };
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

/** Retire a lookup on edit or Undo. In setup, a whole address is read without a click. */
function useSearch(draft: BrandDraft, turns: React.RefObject<Turns>, setup: boolean) {
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Found>();
  const { running, stop: stopRunning } = useRunning(setLoading);
  const auto = useAutoRead(setup, () => void find());
  function stop() {
    auto.cancel();
    stopRunning();
  }
  function edit(value: string) {
    stop();
    setAddress(value);
    setFound(undefined);
    auto.typed(value);
  }
  async function find() {
    auto.cancel();
    // In setup it may have started by itself just before the button was pressed.
    if (!address.trim() || (setup && loading)) {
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
  }
  return { site: { address, edit, find, stop, loading, found, leave: auto.now }, setFound };
}

/** Keep independent turns for manual changes, including a file chosen but still being decoded, or a
 * color changed back. */
export function useWebsite(draft: BrandDraft, setupEdits?: React.RefObject<Turns>) {
  const setup = setupEdits !== undefined;
  const localEdits = useRef(newTurns());
  const turns = setupEdits ?? localEdits;
  const { site, setFound } = useSearch(draft, turns, setup);
  const brand = manualDraft(
    draft,
    turns,
    () => site.edit(''),
    (kind) =>
      setFound((old) => old && { ...old, [kind === 'logo' ? 'addedLogo' : 'addedIcon']: false }),
  );
  const detail = site.found ? summary(site.found, draft) : '';
  return { brand, site: { ...site, setup, summary: detail } };
}
