'use client';

import type { RemovedItem } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import type { SectionMessage } from '../_course/section-parts';
import { restoreLessonAction } from './actions';
import type { RestoreLessonResult } from './change';
import { answerText } from './copy';
import type { RemovedView } from './load';

export interface RestoringOf {
  courseId: string;
  /** The course is published, so learners see a lesson that is back. */
  isLive: boolean;
}

interface Restores extends RestoringOf {
  /** The removed list that came with this server view of the course. */
  view: RemovedView;
  /** The lesson is not among the removed ones any more, whoever restored it. */
  onGone: (id: string) => void;
  /** The list was read again. */
  onRead: (page: RemovedView) => void;
}

const UNREACHABLE = { kind: 'unreachable' } as const;

type RestoreMessage = SectionMessage & { result: RestoreLessonResult['kind'] };

/** The server can report publication ahead of the course view that is on screen. */
function usePublished(isLive: boolean, view: RemovedView) {
  const [publicationHint, setPublicationHint] = useState<RemovedView | null>(null);
  if (publicationHint !== null && (isLive || publicationHint !== view)) {
    setPublicationHint(null);
  }
  return {
    published: isLive || publicationHint === view,
    remember: () => setPublicationHint(view),
  };
}

function useRestoreMessage(published: boolean) {
  const [said, setSaid] = useState<RestoreMessage | null>(null);
  if (!published && said?.result === 'restore_needs_confirmation') {
    setSaid(null);
  }
  const message = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  // When the row goes, focus the reply unless the author has already moved on.
  useEffect(() => {
    if (
      said &&
      (document.activeElement === document.body || document.activeElement === origin.current)
    ) {
      message.current?.focus();
    }
  }, [said]);
  return { said, message, origin, setSaid, clear: () => setSaid(null) };
}

/** Restores one lesson at a time, and says what came of it. */
export function useRestoring({ courseId, isLive, view, onGone, onRead }: Restores) {
  const { published, remember } = usePublished(isLive, view);
  const { said, message, origin, clear, setSaid } = useRestoreMessage(published);
  /** The id of the lesson that is on its way back. */
  const [busy, setBusy] = useState<string | null>(null);
  const sending = useRef(false);

  const restore = async (
    { id, title, kind, removal }: RemovedItem,
    button: HTMLButtonElement,
  ): Promise<void> => {
    if (sending.current) {
      return;
    }
    origin.current = button;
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
      remember();
    }
    if ('list' in result && result.list.kind === 'read') {
      onRead(result.list.page);
    }
    setSaid({
      result: result.kind,
      ok: result.kind === 'restored',
      text: answerText(title, result, kind),
    });
  };
  return { said, busy, message, restore, published, clear };
}

export type Restoring = ReturnType<typeof useRestoring>;
