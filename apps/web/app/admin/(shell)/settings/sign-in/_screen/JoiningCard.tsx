'use client';

import type { JSX } from 'react';
import { Fold, Lead } from '../../../../_ui/Fold';
import * as C from '../_copy/joining';
import { NOT_LOADED } from '../_copy/screen';
import type { JoiningView } from '../_state/joining';
import { ChangeNotice } from './ChangeNotice';
import { JoiningForm } from './JoiningForm';
import { Problem } from './Problem';
import { useChanges } from './useChanges';
import { WaitingList } from './WaitingList';

/** People with a work address who join by themselves, and those who wait for an admin. */
export function JoiningCard({ view }: { view: JoiningView }): JSX.Element {
  const { settings, waiting } = view;
  const changes = useChanges();
  const needsLook = settings === null || waiting.total > 0 || changes.said !== null;
  return (
    <Fold
      title={C.TITLE}
      state={settings ? C.stateText(settings, waiting.total) : NOT_LOADED}
      alert={needsLook}
    >
      <Lead>{C.LEAD}</Lead>
      <ChangeNotice changes={changes} shown={view} />
      <WaitingList waiting={waiting} changes={changes} />
      {settings ? (
        // Drawn anew after each change, so the fields show what is saved now.
        <JoiningForm key={settings.revision} settings={settings} changes={changes} />
      ) : (
        <Problem problem={{ kind: 'error', requestId: null }} rows={C.TITLE} />
      )}
    </Fold>
  );
}
