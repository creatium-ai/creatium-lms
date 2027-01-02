'use client';

import { CoachUrl, type AiCoachBody } from '@open-lms/contracts';
import { useState } from 'react';
import type { AiCoachView } from '../../../../../_api/ai-coach';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import type { Message } from '../../../brand/_screen/Outcome';
import { fieldsToSend } from '../../../../_form/fields-to-send';
import { useLostSaves } from '../../../../_form/useLostSaves';
import { changeCoachAction } from './actions';
import type { AiCoachPictureResult } from './change';
import { COPY, failureOf } from './copy';
import { usePicture } from './use-picture';

export interface Draft {
  isOn: boolean;
  remembers: boolean;
  name: string;
  url: string;
}

const draftOf = ({ isOn, remembers, name, url }: AiCoachView): Draft => ({
  isOn,
  remembers,
  name: name ?? '',
  url: url ?? '',
});
const bodyOf = ({ isOn, remembers, name, url }: Draft): AiCoachBody => ({
  isOn,
  remembers,
  name: name.trim() || null,
  url: url.trim() || null,
});

/** What the form knows of the coach. Each lost save got no answer, so it may be in use. */
interface Known {
  saved: AiCoachView;
  lost: readonly AiCoachBody[];
}

const changedFields = (draft: Draft, { saved, lost }: Known) =>
  fieldsToSend(bodyOf(draft), bodyOf(draftOf(saved)), lost);
const only = <T extends object, K extends keyof T>(from: T, fields: readonly K[]) =>
  Object.fromEntries(fields.map((field) => [field, from[field]])) as Pick<T, K>;

/** What was changed here stays, and all else is shown as it is now. */
const draftAfter = (draft: Draft, before: Known, now: AiCoachView): Draft => ({
  ...draftOf(now),
  ...only(draft, changedFields(draft, before)),
});

export interface Part {
  send: () => Promise<AiCoachPictureResult>;
  /** No answer came, so it may be saved. */
  onLost: () => void;
}

interface Heard {
  onSaved: (coach: AiCoachView) => void;
  onLost: () => void;
}

/** Stops at the first part that fails. Saving again then sends only what is not saved yet. */
async function sendAll(parts: readonly Part[], heard: Heard) {
  for (const { send, onLost } of parts) {
    // A call that never left throws; the person needs the same words as for no answer.
    const result = await send().catch((): AiCoachPictureResult => ({ kind: 'unreachable' }));
    if (result.kind === 'unreachable') {
      onLost();
      heard.onLost();
    }
    if (result.kind !== 'done') {
      return result.kind === 'company_limit' ? result.message : failureOf(result.kind);
    }
    heard.onSaved(result.coach);
  }
  return null;
}

const messageOf = (failure: string | null): Message =>
  failure === null ? { tone: 'done', text: COPY.saved } : { tone: 'failed', text: failure };

/** Whether something is being saved, and what the person is told about it. */
function useSaving() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const run = async (send: () => ReturnType<typeof sendAll>): Promise<void> => {
    setBusy(true);
    setMessage(null);
    const failure = await send();
    setBusy(false);
    setMessage(messageOf(failure));
  };
  return { busy, message, setMessage, run };
}

function useDraft(current: AiCoachView) {
  const [saved, setSaved] = useState(current);
  const [draft, setDraft] = useState(() => draftOf(current));
  const { lost, lose, forget } = useLostSaves<AiCoachBody>();
  const known = { saved, lost };
  const fields = changedFields(draft, known);
  const body = bodyOf(draft);
  const part = { send: () => changeCoachAction(only(body, fields)), onLost: () => lose(body) };
  // The settings go before the picture, so after any answer none of their saves is in doubt.
  const take = (now: AiCoachView): void => {
    setSaved(now);
    setDraft((typed) => draftAfter(typed, known, now));
    forget();
  };
  return { saved, draft, setDraft, take, parts: fields.length === 0 ? [] : [part] };
}

/** The coach in use, what was changed here and not saved, and what came of saving. */
export function useAiCoach(current: AiCoachView) {
  const { saved, draft, setDraft, take, parts: settings } = useDraft(current);
  const picture = usePicture(saved, take);
  const { busy, message, setMessage, run } = useSaving();
  const leaveStale = useFreshAfterLeaving();
  const url = draft.url.trim();
  const isBadLink = url !== '' && !CoachUrl.safeParse(url).success;
  const parts = [...settings, ...picture.parts];
  const save = () =>
    run(async () => {
      const failure = await sendAll(parts, { onSaved: take, onLost: leaveStale });
      if (failure === null) {
        picture.settle();
      }
      return failure;
    });
  return {
    draft,
    isBadLink,
    picture: picture.shown,
    canSave: parts.length > 0 && !isBadLink,
    busy,
    message,
    save,
    pick: async (file: File): Promise<void> => setMessage(await picture.choose(file)),
    set: (change: Partial<Draft>) => {
      setMessage(null);
      setDraft((now) => ({ ...now, ...change }));
    },
    removePicture: picture.remove,
    theirs: picture.theirs,
    keepTheirs: () => {
      setMessage(null);
      picture.settle();
    },
  };
}

export type AiCoachDraft = ReturnType<typeof useAiCoach>;
