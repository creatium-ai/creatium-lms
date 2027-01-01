'use client';

import { meetingAddressOf, type MeetingServerSettings } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { meetingsAction } from './actions';
import type { MeetingsAction, MeetingsAnswer } from './change';

export type Doing = MeetingsAction['do'];
interface Typed {
  address: string;
  secret: string;
}

/** What an action sends. Without a typed secret it is about the saved one. */
function actionOf(
  what: Doing,
  { address, secret }: Typed,
  server: MeetingServerSettings['server'],
): MeetingsAction {
  // A server that somebody else saved since is not checked, replaced or removed.
  const seenChangedAt = server?.changedAt ?? 'none';
  return what === 'remove'
    ? { do: what, seenChangedAt }
    : { do: what, body: { address, seenChangedAt, ...(secret && { secret }) } };
}

const typedFrom = ({ server }: MeetingServerSettings): Typed => ({
  address: server?.address ?? '',
  secret: '',
});

/** The server as stored, what was typed, and how the last action ended. One action at a time. */
export function useMeetingsForm(initial: MeetingServerSettings) {
  const busy = useRef(false);
  const [settings, setSettings] = useState(initial);
  const [typed, setTyped] = useState(() => typedFrom(initial));
  const [replacing, setReplacing] = useState(false);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [answer, setAnswer] = useState<MeetingsAnswer | null>(null);
  const { server } = settings;

  const run = async (what: Doing): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setDoing(what);
    setAnswer(null);
    const said = await meetingsAction(actionOf(what, typed, server)).catch(
      () => ({ kind: 'failed' }) as const,
    );
    busy.current = false;
    setDoing(null);
    setAnswer(said);
    if (said.kind === 'saved') {
      setSettings(said.settings);
      // Drops the secret from the page as soon as it is stored.
      setTyped(typedFrom(said.settings));
      setReplacing(false);
    }
  };
  // The saved secret is only used at its own address.
  const isMoved = meetingAddressOf(typed.address) !== server?.address;
  return {
    ...{ settings, typed, doing, answer, run },
    secretOpen: replacing || isMoved || server === null || server.unreadable,
    replace: () => setReplacing(true),
    type: (change: Partial<Typed>) => {
      setAnswer(null);
      setTyped((now) => ({ ...now, ...change }));
    },
  };
}
export type MeetingsForm = ReturnType<typeof useMeetingsForm>;
