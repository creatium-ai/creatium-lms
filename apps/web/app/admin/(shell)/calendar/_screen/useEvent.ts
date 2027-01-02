'use client';

import type { CalendarEvent } from '@open-lms/contracts';
import { useState } from 'react';
import { newId } from '../../../../_ui/new-id';
import { ownZone } from '../../../../_ui/session-time';
import type { Changes } from '../../settings/sign-in/_screen/useChanges';
import { saveEventAction } from '../_actions';
import { SAID } from '../_copy';
import { eventReason, type EventReason } from '../_reasons';
import { checkDraft, FIELDS, type DraftErrors, type Field } from '../_state/check';
import { changed, draftOf, emptyDraft, type EventDraft } from '../_state/draft';

export const fieldId = (name: Field): string => `event-${name}`;

type Ended = { kind: string } | { kind: 'refused'; reason: EventReason; requestId: string | null };

/** Says how a change ended. True when it was made. */
export function tell(changes: Changes, result: Ended | null, done: string): boolean {
  if (result === null) {
    return false;
  }
  if ('reason' in result) {
    changes.say({ tone: 'problem', text: eventReason(result.reason, result.requestId) });
    return false;
  }
  changes.say({ tone: 'done', text: done });
  return true;
}

export interface EventFormProps {
  /** The event to change, or null for a new one. */
  was: CalendarEvent | null;
  /** Whether the person may plan for more than the people of one course. */
  forAll: boolean;
  changes: Changes;
  onClose: () => void;
}

/** What is typed about an event, what is wrong with it, and saving it. */
export function useEvent({ was, forAll, changes, onClose }: EventFormProps) {
  const [draft, setDraft] = useState(() => (was ? draftOf(was) : emptyDraft(ownZone(), forAll)));
  const [errors, setErrors] = useState<DraftErrors>({});
  // The same for every press, so that a press after a lost answer adds no second event.
  const [id] = useState(newId);
  const set = (change: Partial<EventDraft>): void => {
    setErrors({});
    setDraft((now) => changed(now, change));
  };
  const submit = async (): Promise<void> => {
    const checked = checkDraft(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      const first = FIELDS.find((name) => checked.errors[name]) ?? 'title';
      document.getElementById(fieldId(first))?.focus();
      return;
    }
    const more = was ? { revision: was.revision } : { id };
    const result = await changes.run(() =>
      saveEventAction(was?.id ?? null, { ...checked.value, ...more }),
    );
    if (tell(changes, result, was ? SAID.saved : SAID.added)) {
      onClose();
    }
  };
  return { draft, errors, set, submit };
}
export type EventForm = ReturnType<typeof useEvent>;
