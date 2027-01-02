'use client';

import { GROUP_LIMITS } from '@open-lms/contracts';
import { RemoteSearchSelect, type SelectOption } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { addMembersAction } from '../groups/_actions/actions';
import { BulkDialog } from './BulkDialog';
import type { Chosen } from './choice';
import { CHOOSE_COPY as C, groupTitle } from './copy';
import { ADDED, groupAnswers, type Answer } from './results';
import { useGroupPages } from './useGroupPages';
import { useSend, type Send } from './useSend';

export interface ChosenDialogProps {
  chosen: Chosen;
  onClose: (allDone: boolean) => void;
}

const UNCONFIRMED = { kind: 'refused', reason: 'unconfirmed', requestId: null } as const;

const notSent = (id: string): Answer => ({
  id,
  kind: 'failed',
  why: C.groupNotSent,
  again: true,
});

/** As many at once as the API takes, one call after another. */
function sendTo(groupId: string): Send {
  return async (ids, onProgress) => {
    const answers: Answer[] = [];
    for (let at = 0; at < ids.length; at += GROUP_LIMITS.batch) {
      const some = ids.slice(at, at + GROUP_LIMITS.batch);
      const result = await unlessOld(addMembersAction(groupId, some), UNCONFIRMED);
      if (result === null) {
        const left = ids.slice(at).map(notSent);
        return at === 0 ? null : [...answers, ...left];
      }
      answers.push(...groupAnswers(some, result));
      onProgress(answers.length);
    }
    return answers;
  };
}

/** One group, made by hand, for everyone chosen. */
export function AddChosenToGroup({ chosen, onClose }: ChosenDialogProps): JSX.Element {
  const [group, setGroup] = useState<SelectOption | null>(null);
  const loadPage = useGroupPages();
  const sending = useSend(sendTo(group?.value ?? ''));
  return (
    <BulkDialog
      title={groupTitle(chosen.size)}
      chosen={chosen}
      sending={sending}
      words={ADDED}
      place={typeof group?.label === 'string' ? group.label : ''}
      send={C.groupSend}
      running="Adding"
      ready={group !== null}
      onSend={() => void sending.start([...chosen.keys()])}
      onClose={onClose}
    >
      <RemoteSearchSelect
        label={C.groupField}
        hint={C.groupHint}
        placeholder={C.chooseGroup}
        searchLabel={C.searchGroups}
        value={group?.value ?? null}
        valueLabel={group?.label}
        loadPage={loadPage}
        errorText={() => C.groupsFailed}
        onChange={(_value, option) => setGroup(option)}
      />
    </BulkDialog>
  );
}
