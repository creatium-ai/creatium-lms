'use client';

import { useRef, useState } from 'react';
import { leaveForGood } from '../../_lms/leave';
import { openLmsPath } from '../../_lms/paths';
import { useAddress } from '../../start/useAddress';
import { createLmsAction, type Created } from './actions';
import type { Problem } from './copy';

/** This page leaves the history, so the browser's own Back cannot end up here and make another. */
const setUp = (id: string): void => leaveForGood(openLmsPath({ id }, { setup: true }));

const send = (name: string, slug: string, tried: readonly string[]): Promise<Created> =>
  createLmsAction({ name, slug }, tried).catch((): Created => ({ ok: false, why: 'unknown' }));

/** The address, and those of every press that got no clear answer: an LMS may be there already. */
function useTriedAddress(name: string, editing: boolean) {
  const { slug, edit, alternative } = useAddress(name, editing);
  const [tried, setTried] = useState<readonly string[]>([]);
  const keep = (): void => {
    // Checked again, it would be taken by the LMS that was just made.
    setTried((before) => [...new Set([...before, slug])]);
    edit(slug);
  };
  return { slug, edit, alternative: tried.includes(slug) ? undefined : alternative, tried, keep };
}

/** What is typed for a new LMS, and what came of making it. */
export function useNewLms() {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const address = useTriedAddress(name, !busy);
  const create = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(undefined);
    const result = await send(name, address.slug, address.tried);
    if (result.ok) {
      // Stays busy until the new LMS is on the screen.
      setUp(result.id);
      return;
    }
    sending.current = false;
    setBusy(false);
    setProblem(result.why);
    if (result.why === 'unknown') {
      address.keep();
    }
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
