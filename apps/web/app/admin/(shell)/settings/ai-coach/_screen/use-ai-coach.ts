'use client';

import { CoachUrl, type AiCoachBody, type PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import type { AiCoachView } from '../../../../../_api/ai-coach';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import type { Message } from '../../../brand/_screen/Outcome';
import { shrink } from '../../../brand/_screen/shrink';
import { whyNot } from '../../../brand/_screen/why-not';
import { fieldsToSend } from '../../../../_form/fields-to-send';
import { useLostSaves } from '../../../../_form/useLostSaves';
import { changeCoachAction, changeCoachPictureAction } from './actions';
import type { AiCoachResult } from './change';
import { COPY, failureOf } from './copy';

export interface Draft {
  isOn: boolean;
  name: string;
  url: string;
}

const draftOf = ({ isOn, name, url }: AiCoachView): Draft => ({
  isOn,
  name: name ?? '',
  url: url ?? '',
});
const bodyOf = ({ isOn, name, url }: Draft): AiCoachBody => ({
  isOn,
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

interface Part {
  send: () => Promise<AiCoachResult>;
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
    const result = await send().catch((): AiCoachResult => ({ kind: 'unreachable' }));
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

/** A picture chosen here and not saved. Null: go back to none of our own. */
type Picked = PictureBody | null | undefined;

const shown = (picked: Picked, saved: string | null): string | null =>
  picked === undefined ? saved : picked && `data:${picked.contentType};base64,${picked.data}`;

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

function usePicture(saved: string | null) {
  const [picked, setPicked] = useState<Picked>();
  const { lost, lose, forget } = useLostSaves<Picked>();
  const part = (body: PictureBody | null): Part => ({
    send: () => changeCoachPictureAction(body),
    onLost: () => lose(body),
  });
  return {
    shown: shown(picked, saved),
    parts: picked === undefined ? [] : [part(picked)],
    pick: setPicked,
    // With none in use, taking back the one just chosen changes nothing.
    remove: () => setPicked(saved === null && lost.length === 0 ? undefined : null),
    settle: () => {
      setPicked(undefined);
      forget();
    },
  };
}

/** The coach in use, what was changed here and not saved, and what came of saving. */
export function useAiCoach(current: AiCoachView) {
  const { saved, draft, setDraft, take, parts: settings } = useDraft(current);
  const picture = usePicture(saved.picture);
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
  const pick = async (file: File): Promise<void> => {
    const body = await shrink(file, 'coach');
    setMessage(body ? null : { tone: 'failed', text: COPY[await whyNot(file)] });
    if (body) {
      picture.pick(body);
    }
  };
  return {
    draft,
    isBadLink,
    picture: picture.shown,
    canSave: parts.length > 0 && !isBadLink,
    busy,
    message,
    save,
    pick,
    set: (change: Partial<Draft>) => {
      setMessage(null);
      setDraft((now) => ({ ...now, ...change }));
    },
    removePicture: picture.remove,
  };
}

export type AiCoachDraft = ReturnType<typeof useAiCoach>;
