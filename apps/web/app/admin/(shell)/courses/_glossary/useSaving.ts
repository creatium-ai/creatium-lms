'use client';

import { useState } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import type { TermResult } from './actions';
import { wrongText } from './copy';

/** One save at a time. `done` is called once it is saved. */
export function useSaving<Kind extends string>(done: () => void) {
  const [saving, setSaving] = useState<Kind | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const run = async (kind: Kind, save: () => Promise<TermResult>): Promise<void> => {
    if (saving !== null) {
      return;
    }
    setSaving(kind);
    setWrong(null);
    const result = await unlessOld(save(), 'lost');
    setSaving(null);
    if (result === 'saved') {
      done();
    } else if (result !== null) {
      setWrong(wrongText(result));
    }
  };
  return { saving, wrong, run };
}
