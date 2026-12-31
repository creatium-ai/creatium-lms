import type { OwnFieldList } from '@open-lms/contracts';
import { useState } from 'react';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { orderFieldsAction } from '../_actions/actions';
import { isNowAt } from '../_copy/form';
import { reasonText } from '../_copy/reasons';
import { useFocusOn } from './useFocusOn';

export interface Order {
  /** The fields as they are now: a new order is shown before the page is read again. */
  list: OwnFieldList;
  /** Where the last one went, to be read out. */
  said: string;
  move: (id: string, by: -1 | 1) => void;
}

function moved(ids: readonly string[], id: string, by: number): string[] {
  const rest = ids.filter((one) => one !== id);
  rest.splice(ids.indexOf(id) + by, 0, id);
  return rest;
}

/** Moves a field up or down, one save for each step. */
export function useOrder(shown: OwnFieldList, changes: Changes): Order {
  const [answered, setAnswered] = useState<{ after: OwnFieldList; list: OwnFieldList }>();
  const [said, say] = useState('');
  const focusOn = useFocusOn();
  const list = answered?.after === shown ? answered.list : shown;
  const move = async (id: string, by: -1 | 1): Promise<void> => {
    const ids = moved(
      list.items.map((field) => field.id),
      id,
      by,
    );
    say('');
    const result = await changes.run(() => orderFieldsAction({ seenOrder: list.order, ids }));
    if (result?.kind === 'refused') {
      changes.say({ tone: 'problem', text: reasonText(result.reason, result.requestId) });
      return;
    }
    if (result) {
      const name = result.list.items.find((field) => field.id === id)?.name ?? '';
      setAnswered({ after: shown, list: result.list });
      say(isNowAt(name, ids.indexOf(id) + 1, ids.length));
      focusOn(`[data-field="${id}"] button`);
    }
  };
  return { list, said, move: (id, by) => void move(id, by) };
}
