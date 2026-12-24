'use client';

import { useRef, useState } from 'react';
import { leaveForGood } from '../../_lms/leave';
import { openLmsPath } from '../../_lms/paths';
import { useAddress } from '../../start/useAddress';
import { createLmsAction, type Created } from './actions';
import type { Problem } from './copy';

/** This page leaves the history, so the browser's own Back cannot end up here and make another. */
const setUp = (id: string): void => leaveForGood(openLmsPath({ id }, { setup: true }));

const send = (name: string, slug: string, tried?: string): Promise<Created> =>
  createLmsAction({ name, slug }, tried).catch((): Created => ({ ok: false, why: 'unknown' }));

/** What is typed for a new LMS, and what came of making it. */
export function useNewLms() {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  /** The address of a press that got no clear answer: an LMS may be there already. */
  const [tried, setTried] = useState<string>();
  const sending = useRef(false);
  const address = useAddress(name, !busy);
  const create = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(undefined);
    const result = await send(name, address.slug, tried);
    if (result.ok) {
      // Stays busy until the new LMS is on the screen.
      setUp(result.id);
      return;
    }
    sending.current = false;
    setBusy(false);
    setProblem(result.why);
    if (result.why === 'unknown') {
      // Kept as it is: checked again, it would be taken by the LMS that was just made.
      setTried(address.slug);
      address.edit(address.slug);
    }
  };
  const change = (into: (value: string) => void) => (value: string) => {
    setProblem(undefined);
    into(value);
  };
  return {
    name,
    rename: change(setName),
    address: {
      ...address,
      alternative: address.slug === tried ? undefined : address.alternative,
      edit: change(address.edit),
    },
    problem,
    busy,
    create,
  };
}

export type NewLms = ReturnType<typeof useNewLms>;
