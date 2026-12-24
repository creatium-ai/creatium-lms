'use client';

import { BRAND_PICTURE_KINDS, type BrandLook, type PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { sameLook, STANDARD_LOOK } from '../../../../_brand/palette';
import { lookOf } from '../../../_brand/pick-color';
import { changeLookAction, changePictureAction } from './actions';
import type { BrandResult } from './change';
import { COPY, wordsFor } from './copy';
import type { Message } from './Outcome';
import { shrinkFor } from './shrink';

/** A picture chosen here and not published. Null: go back to having none. */
type Picked = Partial<Record<PictureKind, PictureBody | null>>;

export interface BrandDraft {
  look: BrandLook;
  /** What the page shows: the picture just chosen, else the one in use. */
  pictures: Record<PictureKind, string | null>;
  changed: boolean;
  busy: boolean;
  message: Message;
  /** Going back to the color in use brings back the accent in use with it. */
  setColor: (mainColor: string) => void;
  pick: (kind: PictureKind, file: File) => Promise<void>;
  /** Once every picture chosen is read. False when one could not be. */
  settled: () => Promise<boolean>;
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
  /** The picture it is about, or the colors. */
  of: PictureKind | 'look';
  send: () => Promise<BrandResult>;
}

/** Only what changed is sent, one part at a time. */
function partsOf(look: BrandLook, picked: Picked, saved: BrandView): Part[] {
  const pictures = BRAND_PICTURE_KINDS.flatMap((kind): Part[] => {
    const body = picked[kind];
    return body === undefined ? [] : [{ of: kind, send: () => changePictureAction(kind, body) }];
  });
  const same = sameLook(look, saved.look ?? STANDARD_LOOK);
  return same ? pictures : [{ of: 'look', send: () => changeLookAction(look) }, ...pictures];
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

type Say = (message: Message) => void;

/** The pictures chosen here. Reading a large one takes seconds, and more can happen meanwhile. */
function usePictures(say: Say) {
  const [picked, setPicked] = useState<Picked>({});
  // As it is now, also for a click made before the last picture was read.
  const now = useRef<Picked>({});
  const reading = useRef(new Set<Promise<boolean>>());
  const round = useRef(0);
  const change = (next: Picked) => {
    now.current = next;
    setPicked(next);
  };
  const put = (kind: PictureKind, body: PictureBody | null | undefined) =>
    change({ ...now.current, [kind]: body });
  const read = async (kind: PictureKind, file: File): Promise<boolean> => {
    const started = round.current;
    say(null);
    const body = await shrinkFor(kind, file);
    if (started !== round.current) {
      return true;
    }
    if (body) {
      put(kind, body);
    } else {
      say({ tone: 'failed', text: COPY.unreadable });
    }
    return body !== null;
  };
  const pick = async (kind: PictureKind, file: File) => {
    const job = read(kind, file);
    reading.current.add(job);
    await job;
    reading.current.delete(job);
  };
  const settled = async () => (await Promise.all(reading.current)).every(Boolean);
  const clear = () => {
    round.current += 1;
    change({});
  };
  return { picked, now, put, pick, settled, clear };
}

/** Sends the changes and tells what came of it. */
function usePublish(setMessage: Say, partsNow: () => readonly Part[], onSaved: OnSaved) {
  const [busy, setBusy] = useState(false);
  const publish = async (): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    const result = await sendAll(partsNow(), onSaved);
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
  return { busy, publish };
}

/** The brand in use, what was changed here and not published, and what came of publishing. */
export function useBrand(current: BrandView): BrandDraft {
  const [saved, setSaved] = useState(current);
  const [look, setLook] = useState(current.look ?? STANDARD_LOOK);
  const [message, setMessage] = useState<Message>(null);
  const { picked, now, put, pick, settled, clear } = usePictures(setMessage);
  const partsNow = () => partsOf(look, now.current, saved);
  const sending = usePublish(setMessage, partsNow, (part, brand) => {
    setSaved(brand);
    if (part !== 'look') {
      put(part, undefined);
    }
  });
  return {
    ...sending,
    message,
    look,
    pictures: picturesOf(picked, saved),
    changed: partsOf(look, picked, saved).length > 0,
    setColor: (mainColor) => {
      setMessage(null);
      setLook(saved.look?.mainColor === mainColor ? saved.look : lookOf(mainColor));
    },
    pick,
    settled,
    // With none in use, taking back the one just chosen changes nothing.
    remove: (kind) => put(kind, saved[kind] === null ? undefined : null),
    reset: () => {
      setLook(saved.look ?? STANDARD_LOOK);
      clear();
      setMessage(null);
    },
  };
}
