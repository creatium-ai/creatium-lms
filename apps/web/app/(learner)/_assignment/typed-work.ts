'use client';

import type { MyHandIns } from '@open-lms/contracts';
import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
import { useCloseWarning } from '../../_ui/useCloseWarning';
import { forgetKept, keep, readKept } from '../../admin/(shell)/courses/_modules/kept';
import { checkWork, type WorkDraft } from './work-draft';

const NOTHING: WorkDraft = { way: 'text', text: '', link: '' };
/** An attempt is one person's, at one lesson. So its id says whose text this is, and for what. */
const Kept = z.object({
  owner: z.string(),
  way: z.enum(['text', 'link']),
  text: z.string(),
  link: z.string(),
});

/** The number changes with the shape. */
const keyOf = (attemptId: string): string => `open-lms.hand-in.v1.${attemptId}`;
const hasText = ({ text, link }: WorkDraft): boolean => `${text}${link}`.trim() !== '';

function readTyped(attemptId: string): WorkDraft {
  const kept = readKept(keyOf(attemptId), Kept, attemptId);
  return kept ? { way: kept.way, text: kept.text, link: kept.link } : NOTHING;
}

/** False when this tab has no room for it, or may keep nothing. */
function keepTyped(attemptId: string, draft: WorkDraft): boolean {
  if (hasText(draft)) {
    return keep(keyOf(attemptId), { owner: attemptId, ...draft } satisfies z.infer<typeof Kept>);
  }
  forgetKept(keyOf(attemptId));
  return true;
}

/** Whether the work that waits, or was accepted, is what is typed: its answer got lost. */
function isThere(draft: WorkDraft, { items, canHandIn }: MyHandIns): boolean {
  const checked = checkWork(draft);
  const newest = JSON.stringify(items.at(0)?.work);
  return !canHandIn && checked.ok && JSON.stringify(checked.work) === newest;
}

/**
 * What is typed and not handed in. This tab keeps it, so it is there again after a reload or a new
 * sign-in. Where the tab can't, leaving the page asks first.
 */
export function useTypedWork(attemptId: string) {
  const [typed, setTyped] = useState(() => readTyped(attemptId));
  const [isKept, setKept] = useState(true);
  /** How often work was handed in here. */
  const [handedIn, setHandedIn] = useState(0);
  // As it is when an answer comes, and not as it was when the work was sent.
  const latest = useRef(typed);
  const write = useCallback(
    (next: Partial<WorkDraft>) => {
      latest.current = { ...latest.current, ...next };
      setTyped(latest.current);
      setKept(keepTyped(attemptId, latest.current));
    },
    [attemptId],
  );
  const clear = useCallback(() => write({ text: '', link: '' }), [write]);
  const isUnsent = useCallback(() => hasText(latest.current), []);
  const compare = useCallback(
    (mine: MyHandIns) => {
      if (isThere(latest.current, mine)) {
        clear();
      }
    },
    [clear],
  );
  const landed = () => {
    clear();
    setHandedIn((times) => times + 1);
  };
  useCloseWarning(!isKept && hasText(typed));
  return { typed, write, landed, handedIn, isUnsent, compare };
}

export type TypedWork = ReturnType<typeof useTypedWork>;
