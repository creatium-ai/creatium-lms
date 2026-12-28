'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { BrandView } from '../../../../_api/brand';
import { useCompanyFonts } from '../../../../_brand/CompanyFonts';
import { versionOf } from '../../../../_brand/font-files';
import { FONT_SLOTS, LICENSE_HEADER } from '../../../../_brand/private-fonts';
import { pageLms } from '../../../../_lms/page-lms';
import type { Part } from '../_screen/brand-parts';
import { STYLES, usePreviewFonts, type Style } from './use-preview-fonts';

type Removal = { style: Style; version: string };
const answer = z.object({ version: z.uuid() });

/** Only a version and the style number leave this tab for removals. Names never leave it. */
async function send(style: Style, file?: File, removal?: Removal) {
  const request: RequestInit = { credentials: 'same-origin', redirect: 'error' };
  const url = '/admin-api/brand/fonts/' + FONT_SLOTS[style];
  if (removal) {
    return fetch(url, {
      ...request,
      method: 'DELETE',
      headers: { 'x-brand-font-version': removal.version },
    });
  }
  return fetch(url, {
    ...request,
    method: 'PUT',
    headers: { 'content-type': 'application/octet-stream', [LICENSE_HEADER]: 'true' },
    body: file,
  });
}

type Scope = NonNullable<ReturnType<typeof useCompanyFonts>>;
type Live = { current: BrandView };
type Change = { style: Style; file?: File; removal?: Removal };

function publication(
  scope: Scope,
  live: Live,
  change: Change,
  done: (version: string) => void,
): Part {
  const { style, file, removal } = change;
  return {
    of: 'font',
    send: async () => {
      if (pageLms() !== scope.company) {
        return { kind: 'company_changed' };
      }
      const result = await send(style, file, removal);
      if (result.status === 409) {
        return { kind: 'company_limit', message: 'Check your company storage and try again.' };
      }
      if (!result.ok) {
        return { kind: result.status === 403 ? 'refused' : 'failed' };
      }
      done(answer.parse(await result.json()).version);
      scope.reload();
      return { kind: 'done', brand: live.current };
    },
  };
}

function useSelection(scope: Scope | null, edited: () => void) {
  const preview = usePreviewFonts();
  const [removal, setRemoval] = useState<Removal>();
  const [licensed, confirm] = useState(false);
  const style = removal?.style ?? STYLES.find((kind) => preview.fonts[kind]);
  function clear() {
    if (style) {
      preview.remove(style);
    }
    setRemoval(undefined);
  }
  function remove(kind: Style) {
    edited();
    if (preview.fonts[kind]) {
      clear();
      return;
    }
    const version = versionOf(scope?.fonts[kind]);
    if (version) {
      setRemoval({ style: kind, version });
    }
  }
  const choose = async (kind: Style, file: File) => {
    edited();
    await preview.choose(kind, file);
  };
  function setLicensed(value: boolean) {
    if (!value) {
      clear();
    }
    confirm(value);
  }
  const selection = { style, removal, clear, remove, licensed, setLicensed };
  return { ...selection, preview: { ...preview, choose } };
}

/** File objects belong in memory only. Brand's picture recovery data never includes a font. */
export function useFontDraft(live: Live, edited: () => void) {
  const scope = useCompanyFonts();
  const selection = useSelection(scope, edited);
  const { style, removal, licensed, preview } = selection;
  const [names, setNames] = useState<Record<string, string>>({});
  const file = style && preview.fonts[style]?.file;
  const pending = useRef<Part | undefined>(undefined);
  function clear() {
    pending.current = undefined;
    selection.clear();
  }
  function saved(version: string) {
    if (file) {
      setNames((old) => ({ ...old, [version]: file.name }));
    }
    clear();
  }
  const part =
    scope && style && (removal || (file && licensed))
      ? publication(scope, live, { style, removal, file }, saved)
      : undefined;
  // Publish can be clicked as soon as it is enabled. Its upload must be ready in that commit.
  useLayoutEffect(() => {
    pending.current = part;
  }, [part]);
  return {
    ...selection,
    scope,
    part,
    clear,
    now: () => pending.current,
    name: (kind: Style) => names[versionOf(scope?.fonts[kind]) ?? ''],
  };
}
export type FontDraft = ReturnType<typeof useFontDraft>;
