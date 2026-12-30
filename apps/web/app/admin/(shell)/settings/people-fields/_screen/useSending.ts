import type { OwnField, OwnFieldChangesBody, OwnFieldUse } from '@open-lms/contracts';
import { useRef } from 'react';
import type { Heard } from '../../../../_form/save-seen';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { changeFieldAction } from '../_actions/actions';
import type { ChangeResult } from '../_actions/change-field';
import type { Refused } from '../_actions/outcome';
import type { LostChoice } from '../_copy/change';
import { bodyOfChange, valuesOf } from '../_state/change';
import type { FieldDraft } from '../_state/draft';

/** Null when another change was already on its way. */
export type Answer = ChangeResult | Refused | null;

export interface Sending {
  save: (change: Partial<FieldDraft>) => Promise<Answer>;
  /** The same once more, for exactly the people that were told. */
  again: (peopleHash: string) => Promise<Answer>;
  hear: (answer: Answer) => Heard<FieldDraft>;
  /** Choices with their names, as they were last read. */
  named: (lost: OwnFieldUse['options']) => LostChoice[];
}

/** Sends changes of one field, each made from the newest version that was read. */
export function useSending(field: OwnField, changes: Changes): Sending {
  const newest = useRef(field);
  const sent = useRef<OwnFieldChangesBody>({ revision: field.revision });
  const send = (body: OwnFieldChangesBody): Promise<Answer> =>
    changes.run<ChangeResult>(() => changeFieldAction(field.id, body));
  return {
    save: (change) => {
      sent.current = bodyOfChange(change, newest.current);
      return send(sent.current);
    },
    again: (peopleHash) => send({ ...sent.current, seenPeopleHash: peopleHash }),
    hear: (answer) => {
      const now = answer?.kind === 'moved' ? answer.field : null;
      // With the same version again the API was only busy, and to send on would never end.
      if (now && now.revision !== newest.current.revision) {
        newest.current = now;
        return { kind: 'moved', now: valuesOf(now) };
      }
      const isLost = answer?.kind === 'refused' && answer.reason === 'unreachable';
      return { kind: isLost ? 'lost' : 'other' };
    },
    named: (lost) =>
      lost.flatMap(({ id, people }) => {
        const name = newest.current.options.find((option) => option.id === id)?.name;
        return name === undefined ? [] : [{ name, people }];
      }),
  };
}
