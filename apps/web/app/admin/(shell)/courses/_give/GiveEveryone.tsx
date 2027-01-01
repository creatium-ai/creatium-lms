'use client';

import { useState, type JSX } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import { GIVE_COPY as C } from './copy';
import type { From } from './everyone';
import { GiveDialog, type GiveDialogProps } from './GiveDialog';
import { Problem } from './Problem';
import { useEveryone } from './useEveryone';

/** Gives several courses to everyone who is in a group or a team now. */
export function GiveEveryone({ from }: { from: From }): JSX.Element {
  const [people, setPeople] = useState<GiveDialogProps['people'] | null>(null);
  const everyone = useEveryone((found) =>
    setPeople(new Map(found.map(({ id, name }) => [id, name]))),
  );
  return (
    <>
      <TouchButton variant="secondary" loading={everyone.busy} onClick={() => everyone.ask(from)}>
        {C.giveSeveral}
      </TouchButton>
      {people === null ? null : (
        <GiveDialog people={people} note={C.nowOnly} onClose={() => setPeople(null)} />
      )}
      {everyone.problem === null ? null : (
        <Problem title={C.giveSeveral} text={everyone.problem} onClose={everyone.forget} />
      )}
    </>
  );
}
