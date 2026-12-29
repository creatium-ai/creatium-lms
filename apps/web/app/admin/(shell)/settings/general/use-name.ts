'use client';

import { CompleteSetup, type Setup } from '@open-lms/contracts';
import { useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { saveSetup, type SaveProblem, type SaveResult } from '../../../setup/actions';

const LOST: SaveResult = { kind: 'unreachable' };

/** The company's name as it is typed. Saving it never finishes setup that is still open. */
export function useName(organisationId: string, initial: Setup) {
  const leaveStale = useFreshAfterLeaving();
  const [saved, setSaved] = useState(initial);
  const [name, setName] = useState(initial.name);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveProblem | 'saved' | null>(null);

  const save = async () => {
    if (busy) {
      return;
    }
    if (!CompleteSetup.shape.name.safeParse(name).success) {
      setOutcome('name');
      return;
    }
    setBusy(true);
    setOutcome(null);
    const body = { name, previousName: saved.name, version: saved.version, finish: false };
    const result = await saveSetup(organisationId, body).catch(() => LOST);
    setBusy(false);
    setOutcome(result.kind);
    if (result.kind === 'saved') {
      setSaved(result.setup);
      setName(result.setup.name);
    } else if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  const type = (value: string) => {
    setName(value);
    setOutcome(null);
  };
  return { name, type, busy, outcome, save, changed: name !== saved.name };
}
