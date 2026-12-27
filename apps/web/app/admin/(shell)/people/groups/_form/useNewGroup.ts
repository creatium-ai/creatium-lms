import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { NewGroupBody } from '@open-lms/contracts';
import { newId } from '../../../../../_ui/new-id';
import { useLostTries } from '../../../../../_ui/useLostTries';
import { makeGroupAction } from '../_actions/actions';
import type { Refused } from '../_actions/outcome';
import { groupHref } from '../_list/list-state';
import { useGroupForm, type GroupForm } from './useGroupForm';

const NO_ANSWER: Refused = { kind: 'refused', reason: 'unreachable', requestId: null };

/** Names what is sent, and the same words sent again after a lost answer by the same key. */
function useKey(): (body: NewGroupBody) => NewGroupBody {
  const sent = useRef({ words: '', key: '' });
  return (body) => {
    const words = JSON.stringify(body);
    if (sent.current.words !== words) {
      sent.current = { words, key: newId() };
    }
    return { ...body, key: sent.current.key };
  };
}

/** Makes a group, then goes to it. */
export function useNewGroup(): { form: GroupForm; sending: boolean } {
  const router = useRouter();
  const busy = useRef(false);
  const withKey = useKey();
  const [sending, setSending] = useState(false);
  const { hear, mayBeMine } = useLostTries();
  const form = useGroupForm({ name: '', description: '' }, async (body) => {
    // A second Enter lands before the first render that shows the button as busy.
    if (busy.current) {
      return null;
    }
    busy.current = true;
    setSending(true);
    const result = await makeGroupAction(withKey(body)).catch(() => NO_ANSWER);
    if (result.kind === 'created') {
      // Busy until the group is shown, so it cannot be made twice.
      router.push(`${groupHref(result.id)}?created=1`);
      return null;
    }
    busy.current = false;
    setSending(false);
    if (result.kind !== 'refused') {
      return result;
    }
    if (result.reason === 'signed_out') {
      router.refresh();
    }
    hear(body.name, result.reason);
    const isMine = result.reason === 'name_taken' && mayBeMine(body.name);
    return isMine ? { ...result, reason: 'maybe_yours' } : result;
  });
  return { form, sending };
}
