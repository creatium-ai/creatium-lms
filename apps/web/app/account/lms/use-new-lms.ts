'use client';

import { useRef, useState } from 'react';
import { openLmsPath } from '../../_lms/paths';
import { useAddress } from '../../start/useAddress';
import { createLmsAction, type Created } from './actions';
import type { Problem } from './copy';

/**
 * Leaves for the setup of the new LMS, whole: nothing of the one before may stay in the tab. This
 * page leaves the history too, so the browser's own Back cannot end up here and make another one.
 */
const setUp = (id: string): void => window.location.replace(openLmsPath({ id }, { setup: true }));

const send = (name: string, slug: string): Promise<Created> =>
  createLmsAction({ name, slug }).catch((): Created => ({ ok: false, why: 'unknown' }));

/** What is typed for a new LMS, and what came of making it. */
export function useNewLms() {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const address = useAddress(name, !busy);
  const create = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(undefined);
    const result = await send(name, address.slug);
    if (result.ok) {
      // Stays busy until the new LMS is on the screen.
      setUp(result.id);
      return;
    }
    sending.current = false;
    setBusy(false);
    setProblem(result.why);
  };
  const change = (into: (value: string) => void) => (value: string) => {
    setProblem(undefined);
    into(value);
  };
  return {
    name,
    rename: change(setName),
    address: { ...address, edit: change(address.edit) },
    problem,
    busy,
    create,
  };
}

export type NewLms = ReturnType<typeof useNewLms>;
