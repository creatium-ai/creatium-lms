'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import type { SectionMessage } from '../_course/section-parts';
import { removeCategoryAction } from './actions';
import { refusedText, removedText } from './copy';
import type { CategoryRow } from './model';

const UNREACHABLE = { kind: 'unreachable' } as const;

/** Taking a category from people: asks first, then says what came of it. */
export function useRemoveCategory() {
  const router = useRouter();
  const [asking, setAsking] = useState<CategoryRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<SectionMessage | null>(null);

  const remove = async (): Promise<void> => {
    if (asking === null || busy) {
      return;
    }
    setBusy(true);
    const answer = await unlessOld(removeCategoryAction(asking.id), UNREACHABLE);
    setBusy(false);
    setAsking(null);
    if (answer?.kind === 'done') {
      setMessage({ ok: true, text: removedText(asking.category, asking.name) });
      refreshAfterChange(router);
    } else if (answer !== null) {
      setMessage({ ok: false, text: refusedText(answer) });
    }
  };

  return { asking, busy, message, ask: setAsking, remove, say: setMessage };
}

export type RemoveCategory = ReturnType<typeof useRemoveCategory>;
