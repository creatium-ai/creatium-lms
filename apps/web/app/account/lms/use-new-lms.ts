'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { STANDARD_LOOK } from '../../_brand/palette';
import { openLmsPath } from '../../_lms/paths';
import type { RefusedLms } from '../../_lms/wanted-lms';
import { lookOf } from '../../admin/_brand/pick-color';
import { shrinkFor } from '../../admin/(shell)/brand/_screen/shrink';
import { useAddress } from '../../start/useAddress';
import { createLmsAction, type Created } from './actions';
import type { Problem } from './copy';

interface Fields {
  name: string;
  color: string;
  logo: PictureBody | null;
}

const START: Fields = {
  name: '',
  color: STANDARD_LOOK.mainColor,
  logo: null,
};

/** Leaves this page for the new LMS, whole: nothing of the one before may stay in the tab. */
const open = (id: string): void => window.location.assign(openLmsPath({ id }));

/** What is typed, and what is wrong with it. */
function useFields(refused?: RefusedLms) {
  const [fields, setFields] = useState({ ...START, name: refused?.name ?? '' });
  const [problem, setProblem] = useState<Problem | undefined>(refused?.why);
  const update = (changes: Partial<Fields>): void => {
    setProblem(undefined);
    setFields((now) => ({ ...now, ...changes }));
  };
  const pick = async (file: File): Promise<void> => {
    const logo = await shrinkFor('logo', file);
    if (logo) {
      update({ logo });
    } else {
      setProblem('logo');
    }
  };
  return { fields, problem, setProblem, update, pick };
}

const send = ({ name, color, logo }: Fields, slug: string): Promise<Created> =>
  createLmsAction({
    name,
    slug,
    ...(color === START.color ? {} : { look: lookOf(color) }),
    ...(logo ? { logo } : {}),
  }).catch((): Created => ({ ok: false, why: 'unknown' }));

/** What is typed for a new LMS, and what came of making it. */
/** `refused`: what they typed on the sign-up page, and why it was not made. */
export function useNewLms(refused?: RefusedLms) {
  const { fields, problem, setProblem, update, pick } = useFields(refused);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const address = useAddress(fields.name, !busy, refused?.slug);
  const create = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(undefined);
    const result = await send(fields, address.slug);
    if (result.ok) {
      // Stays busy until the new LMS is on the screen.
      open(result.id);
      return;
    }
    sending.current = false;
    setBusy(false);
    setProblem(result.why);
  };
  const edit = (slug: string): void => {
    setProblem(undefined);
    address.edit(slug);
  };
  return { ...fields, address: { ...address, edit }, problem, busy, update, pick, create };
}

export type NewLms = ReturnType<typeof useNewLms>;
