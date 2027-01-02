import type { LearnerThemeId } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { ownBeside } from './brand-parts';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import type { Message } from './Outcome';
import type { OnSaved } from './send-parts';
import type { Turn } from './turn';
import type { Chosen } from './use-chosen';
import type { Say } from './use-pictures';
import { usePublish, type usePublishEdits } from './use-publish';
import { useSeen } from './use-seen';
import { useSelfSaving } from './use-self-saving';

export interface SaveOptions {
  waitForPictures?: boolean;
  discardConflictingIcon?: boolean;
  /** The colors and the theme are saved by themselves, and only the rest waits for Publish. */
  savesItself?: boolean;
}

interface Page extends SaveOptions {
  fallback: LearnerThemeId;
  setMessage: Say;
  edits: ReturnType<typeof usePublishEdits>;
}

/** The two ways to be saved, by itself and with Publish. They take turns. */
export function useSaves(draft: Chosen, page: Page) {
  const { fallback, setMessage, edits } = page;
  const { chosen, pictures, partsNow } = draft;
  const [unsure, setUnsure] = useState<Message>(null);
  const turn: Turn = useRef(null);
  const onSaved: OnSaved = (...answer) => {
    setUnsure(null);
    draft.onSaved(...answer);
  };
  const answers = useSeen(draft, fallback);
  const itself = { turn, answers, fallback, on: !!page.savesItself };
  const own = useSelfSaving({ ...draft, onSaved }, itself);
  const publishing = usePublish({
    setMessage,
    unsure: [unsure, setUnsure],
    turn,
    partsNow: () => {
      const waits = ownBeside(chosen.now.current, draft.live.current.look ?? STANDARD_LOOK);
      return own.toPublish(partsNow(), waits);
    },
    onStart: own.flush,
    onSaved: (part, brand, sent) => {
      // Publish can save a picker edit alongside a suggested color after autosave failed.
      if (part.of === 'look') {
        own.clearLookFailure();
      }
      draft.onSaved(part, brand, sent);
    },
    onIconChanged: page.discardConflictingIcon ? () => pictures.discard('icon') : undefined,
    beforeSend: page.waitForPictures ? edits.waitFor(pictures.pendingReads) : undefined,
  });
  return { own, unsure, ...publishing };
}
