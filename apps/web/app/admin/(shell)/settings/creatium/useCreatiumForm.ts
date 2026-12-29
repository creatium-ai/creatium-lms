'use client';

import type { CreatiumSettings } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { creatiumAction } from './actions';
import type { CreatiumAction, CreatiumAnswer } from './change';

export type Doing = CreatiumAction['do'];

/** What an action sends. A check without a typed key is of the saved one. */
function actionOf(what: Doing, key: string, saved: CreatiumSettings['key']): CreatiumAction {
  // A key that somebody else saved since is not checked, replaced or removed.
  const seenChangedAt = saved?.changedAt ?? 'none';
  switch (what) {
    case 'remove':
      return { do: what, seenChangedAt };
    case 'save':
      return { do: what, body: { key, seenChangedAt } };
    case 'check':
      return { do: what, body: key ? { key } : { seenChangedAt } };
  }
}

/** The key as stored, what was typed, and how the last action ended. One action at a time. */
export function useCreatiumForm(initial: CreatiumSettings) {
  const busy = useRef(false);
  const [settings, setSettings] = useState(initial);
  const [typed, setTyped] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [answer, setAnswer] = useState<CreatiumAnswer | null>(null);

  const run = async (what: Doing): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setDoing(what);
    setAnswer(null);
    const said = await creatiumAction(actionOf(what, typed, settings.key)).catch(
      () => ({ kind: 'failed' }) as const,
    );
    busy.current = false;
    setDoing(null);
    setAnswer(said);
    if (said.kind === 'saved') {
      setSettings(said.settings);
      // Drops the key from the page as soon as it is stored.
      setTyped('');
      setReplacing(false);
    }
  };
  return {
    ...{ settings, typed, doing, answer, run },
    keyOpen: settings.key === null || replacing,
    replace: () => setReplacing(true),
    type: (value: string) => {
      setAnswer(null);
      setTyped(value);
    },
  };
}
export type CreatiumForm = ReturnType<typeof useCreatiumForm>;
