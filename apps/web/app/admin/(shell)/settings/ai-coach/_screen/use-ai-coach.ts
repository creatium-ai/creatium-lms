'use client';

import { CoachUrl, type AiCoachBody, type PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import type { AiCoachView } from '../../../../../_api/ai-coach';
import type { Message } from '../../../brand/_screen/Outcome';
import { shrink } from '../../../brand/_screen/shrink';
import { whyNot } from '../../../brand/_screen/why-not';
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
const FIELDS = ['isOn', 'name', 'url'] as const;

function changedFields(draft: Draft, saved: AiCoachView) {
  const [now, before] = [bodyOf(draft), bodyOf(draftOf(saved))];
  return FIELDS.filter((field) => now[field] !== before[field]);
}
const only = <T extends object, K extends keyof T>(from: T, fields: readonly K[]) =>
  Object.fromEntries(fields.map((field) => [field, from[field]])) as Pick<T, K>;

/** What was changed here stays, and all else is shown as it is now. */
const draftAfter = (draft: Draft, before: AiCoachView, now: AiCoachView): Draft => ({
  ...draftOf(now),
  ...only(draft, changedFields(draft, before)),
});

type Send = () => Promise<AiCoachResult>;

/** Stops at the first part that fails. Saving again then sends only what is not saved yet. */
async function sendAll(parts: readonly Send[], onSaved: (coach: AiCoachView) => void) {
  for (const send of parts) {
    // A call that never left throws; the person needs the same words as for no answer.
    const result = await send().catch((): AiCoachResult => ({ kind: 'unreachable' }));
    if (result.kind !== 'done') {
      return result.kind === 'company_limit' ? result.message : failureOf(result.kind);
    }
    onSaved(result.coach);
  }
  return null;
}

/** A picture chosen here and not saved. Null: go back to none of our own. */
type Picked = PictureBody | null | undefined;

const shown = (picked: Picked, saved: string | null): string | null =>
  picked === undefined ? saved : picked && `data:${picked.contentType};base64,${picked.data}`;

function partsOf(draft: Draft, picked: Picked, saved: AiCoachView): Send[] {
  const fields = changedFields(draft, saved);
  const change = only(bodyOf(draft), fields);
  const settings = fields.length === 0 ? [] : [() => changeCoachAction(change)];
  return picked === undefined ? settings : [...settings, () => changeCoachPictureAction(picked)];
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
  const take = (now: AiCoachView): void => {
    setSaved(now);
    setDraft((typed) => draftAfter(typed, saved, now));
  };
  return { saved, draft, setDraft, take };
}

/** The coach in use, what was changed here and not saved, and what came of saving. */
export function useAiCoach(current: AiCoachView) {
  const { saved, draft, setDraft, take } = useDraft(current);
  const [picked, setPicked] = useState<Picked>();
  const { busy, message, setMessage, run } = useSaving();
  const url = draft.url.trim();
  const isBadLink = url !== '' && !CoachUrl.safeParse(url).success;
  const parts = partsOf(draft, picked, saved);
  const save = () =>
    run(async () => {
      const failure = await sendAll(parts, take);
      if (failure === null) {
        setPicked(undefined);
      }
      return failure;
    });
  const pick = async (file: File): Promise<void> => {
    const body = await shrink(file, 'coach');
    setMessage(body ? null : { tone: 'failed', text: COPY[await whyNot(file)] });
    if (body) {
      setPicked(body);
    }
  };
  return {
    draft,
    isBadLink,
    picture: shown(picked, saved.picture),
    canSave: parts.length > 0 && !isBadLink,
    busy,
    message,
    save,
    pick,
    set: (change: Partial<Draft>) => {
      setMessage(null);
      setDraft((now) => ({ ...now, ...change }));
    },
    // With none in use, taking back the one just chosen changes nothing.
    removePicture: () => setPicked(saved.picture === null ? undefined : null),
  };
}

export type AiCoachDraft = ReturnType<typeof useAiCoach>;
