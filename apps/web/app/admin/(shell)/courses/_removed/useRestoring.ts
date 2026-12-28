'use client';

import type { RemovedItem } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import type { SectionMessage } from '../_course/section-parts';
import { restoreLessonAction } from './actions';
import { answerText } from './copy';
import type { RemovedView } from './load';

export interface RestoringOf {
  courseId: string;
  /** The course is published, so learners see a lesson that is back. */
  isLive: boolean;
}

interface Restores extends RestoringOf {
  /** The lesson is not among the removed ones any more, whoever restored it. */
  onGone: (id: string) => void;
  /** The list was read again. */
  onRead: (page: RemovedView) => void;
}

const UNREACHABLE = { kind: 'unreachable' } as const;

/** Restores one lesson at a time, and says what came of it. */
export function useRestoring({ courseId, isLive, onGone, onRead }: Restores) {
  const [publishedMeanwhile, setPublishedMeanwhile] = useState(false);
  const published = isLive || publishedMeanwhile;
  const [said, setSaid] = useState<SectionMessage | null>(null);
  /** The id of the lesson that is on its way back. */
  const [busy, setBusy] = useState<string | null>(null);
  const sending = useRef(false);
  const message = useRef<HTMLDivElement>(null);
  // The row goes, and its button with it: what is said about it has the focus instead.
  useEffect(() => {
    if (said) {
      message.current?.focus();
    }
  }, [said]);

  const restore = async ({ id, title, removal }: RemovedItem): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setSaid(null);
    setBusy(id);
    const result = await restoreLessonAction(courseId, id, removal, published || undefined).catch(
      () => UNREACHABLE,
    );
    sending.current = false;
    setBusy(null);
    if (result.kind === 'restored' || result.kind === 'gone') {
      onGone(id);
    }
    if (result.kind === 'restore_needs_confirmation') {
      setPublishedMeanwhile(true);
    }
    if ('list' in result && result.list.kind === 'read') {
      onRead(result.list.page);
    }
    setSaid({ ok: result.kind === 'restored', text: answerText(title, result, published) });
  };
  return { said, busy, message, restore, published, clear: () => setSaid(null) };
}

export type Restoring = ReturnType<typeof useRestoring>;
