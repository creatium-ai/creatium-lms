'use client';

import {
  BRAND_PICTURE_KINDS,
  type BrandLook,
  type LearnerThemeId,
  type PictureBody,
} from '@open-lms/contracts';
import { useState } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { sameLook, STANDARD_LOOK } from '../../../../_brand/palette';
import { lookOf } from '../../../_brand/pick-color';
import { changeLookAction, changePictureAction, changeThemeAction } from './actions';
import type { BrandResult } from './change';
import { COPY, wordsFor } from './copy';
import type { Message } from './Outcome';
import { shrinkFor } from './shrink';

/** A picture chosen here and not published. Null: go back to having none. */
type Picked = Partial<Record<PictureKind, PictureBody | null>>;

export interface BrandDraft {
  look: BrandLook;
  theme: LearnerThemeId;
  /** What the page shows: the picture just chosen, else the one in use. */
  pictures: Record<PictureKind, string | null>;
  changed: boolean;
  busy: boolean;
  message: Message;
  /** Going back to the color in use brings back the accent in use with it. */
  setColor: (mainColor: string) => void;
  setTheme: (theme: LearnerThemeId) => void;
  pick: (kind: PictureKind, file: File) => Promise<void>;
  remove: (kind: PictureKind) => void;
  /** True once nothing is left to save. */
  publish: () => Promise<boolean>;
  /** Forgets what was changed here and not saved. */
  reset: () => void;
}

const addressOf = (picked: PictureBody | null): string | null =>
  picked && `data:${picked.contentType};base64,${picked.data}`;

function shown(kind: PictureKind, picked: Picked, saved: BrandView): string | null {
  const own = picked[kind];
  return own === undefined ? saved[kind] : addressOf(own);
}

const picturesOf = (picked: Picked, saved: BrandView): BrandDraft['pictures'] => ({
  logo: shown('logo', picked, saved),
  background: shown('background', picked, saved),
  signIn: shown('signIn', picked, saved),
  adminHome: shown('adminHome', picked, saved),
});

interface Part {
  /** The picture it is about, the colors, or the theme. */
  of: PictureKind | 'look' | 'theme';
  send: () => Promise<BrandResult>;
}

type Choice = Pick<BrandDraft, 'look' | 'theme'>;

const choiceOf = ({ look, theme }: BrandView, fallback: LearnerThemeId): Choice => ({
  look: look ?? STANDARD_LOOK,
  theme: theme ?? fallback,
});

const lookFor = (mainColor: string, { look }: BrandView): BrandLook =>
  look?.mainColor === mainColor ? look : lookOf(mainColor);

/** Only what changed is sent, one part at a time. */
function partsOf(choice: Choice, inUse: Choice, picked: Picked): Part[] {
  const { look, theme } = choice;
  const pictures = BRAND_PICTURE_KINDS.flatMap((kind): Part[] => {
    const body = picked[kind];
    return body === undefined ? [] : [{ of: kind, send: () => changePictureAction(kind, body) }];
  });
  const parts: Part[] = [];
  if (theme !== inUse.theme) {
    parts.push({ of: 'theme', send: () => changeThemeAction(theme) });
  }
  if (!sameLook(look, inUse.look)) {
    parts.push({ of: 'look', send: () => changeLookAction(look) });
  }
  return [...parts, ...pictures];
}

type OnSaved = (part: Part['of'], brand: BrandView) => void;

/** Stops at the first part that fails. Publishing again then sends only what is not saved yet. */
async function sendAll(parts: readonly Part[], onSaved: OnSaved): Promise<BrandResult | null> {
  let last: BrandResult | null = null;
  for (const { of, send } of parts) {
    // A call that never left throws; the person needs the same words as for no answer.
    last = await send().catch((): BrandResult => ({ kind: 'unreachable' }));
    if (last.kind !== 'done') {
      return last;
    }
    onSaved(of, last.brand);
  }
  return last;
}

/** Sends the changes and tells what came of it. */
function usePublish(parts: readonly Part[], onSaved: OnSaved) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const publish = async (): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    const result = await sendAll(parts, onSaved);
    setBusy(false);
    if (result?.kind === 'done') {
      setMessage({ tone: 'done', text: COPY.published });
    } else if (result) {
      setMessage({
        tone: 'failed',
        text: wordsFor(result),
      });
    }
    return result === null || result.kind === 'done';
  };
  return { busy, message, setMessage, publish };
}

/**
 * The brand in use, what was changed here and not published, and what came of publishing.
 * `fallback` is the theme learners see while none was picked.
 */
export function useBrand(current: BrandView, fallback: LearnerThemeId): BrandDraft {
  const [saved, setSaved] = useState(current);
  const [choice, setChoice] = useState(choiceOf(current, fallback));
  const [picked, setPicked] = useState<Picked>({});
  const put = (kind: PictureKind, body: PictureBody | null | undefined) =>
    setPicked((now) => ({ ...now, [kind]: body }));
  const parts = partsOf(choice, choiceOf(saved, fallback), picked);
  const { setMessage, ...sending } = usePublish(parts, (part, brand) => {
    setSaved(brand);
    if (part !== 'look' && part !== 'theme') {
      put(part, undefined);
    }
  });
  const edit = (change: Partial<Choice>) => {
    setMessage(null);
    setChoice((now) => ({ ...now, ...change }));
  };
  const pick = async (kind: PictureKind, file: File) => {
    const body = await shrinkFor(kind, file);
    setMessage(body ? null : { tone: 'failed', text: COPY.unreadable });
    if (body) {
      put(kind, body);
    }
  };
  return {
    ...sending,
    ...choice,
    pictures: picturesOf(picked, saved),
    changed: parts.length > 0,
    setColor: (mainColor) => edit({ look: lookFor(mainColor, saved) }),
    setTheme: (theme) => edit({ theme }),
    pick,
    // With none in use, taking back the one just chosen changes nothing.
    remove: (kind) => put(kind, saved[kind] === null ? undefined : null),
    reset: () => {
      setChoice(choiceOf(saved, fallback));
      setPicked({});
      setMessage(null);
    },
  };
}
