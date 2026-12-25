'use client';

import { CompanySlug } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { leaveForGood } from '../../_lms/leave';
import { openLmsPath } from '../../_lms/paths';
import type { RefusedLms } from '../../_lms/wanted-lms';
import { useAddress } from '../../start/useAddress';
import { createLmsAction, type Created } from './actions';
import type { Problem } from './copy';

/** This page leaves the history, so the browser's own Back cannot end up here and make another. */
const setUp = (id: string): void => leaveForGood(openLmsPath({ id }, { setup: true }));

const send = (name: string, slug: string, tried: readonly string[]): Promise<Created> =>
  createLmsAction({ name, slug }, tried).catch((): Created => ({ ok: false, why: 'unknown' }));

/** The address, and those of every press that got no clear answer: an LMS may be there already. */
function useTriedAddress(name: string, editing: boolean, first?: string) {
  const { slug, edit, alternative } = useAddress(name, editing, first);
  const [tried, setTried] = useState<readonly string[]>([]);
  const keep = (): void => {
    // No LMS can be at an address that is not allowed, so there is nothing to look for.
    if (CompanySlug.safeParse(slug).success) {
      setTried((before) => [...new Set([...before, slug])]);
    }
    // Checked again, it would be taken by the LMS that was just made.
    edit(slug);
  };
  return { slug, edit, alternative: tried.includes(slug) ? undefined : alternative, tried, keep };
}

/**
 * What is typed for a new LMS, and what came of making it. `refused` is what they typed on the
 * sign-up page, and why it was not made.
 */
export function useNewLms(refused?: RefusedLms) {
  const [name, setName] = useState(refused?.name ?? '');
  const [problem, setProblem] = useState<Problem | undefined>(refused?.why);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const address = useTriedAddress(name, !busy, refused?.slug);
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
