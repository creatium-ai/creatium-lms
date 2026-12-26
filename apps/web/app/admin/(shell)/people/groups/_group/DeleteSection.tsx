'use client';

import type { Group } from '@open-lms/contracts';
import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import * as S from '../../_person/styles';
import { deleteGroupAction } from '../_actions/actions';
import { memberCount, MEMBERS_MOVED } from '../_copy/groups';
import { GROUPS_PATH } from '../_list/list-state';
import { ChangeMessage, problemMessage } from './ChangeMessage';
import type { GroupChanges } from './useGroupChanges';

export interface DeleteSectionProps {
  group: Group;
  changes: GroupChanges;
  /** True from the moment the delete is sent: the page may then find no group before it leaves. */
  onLeaving: (leaving: boolean) => void;
}

const inIt = (count: number): string =>
  count === 0
    ? 'Nobody is in it.'
    : `${memberCount(count)} ${count === 1 ? 'is' : 'are'} in it. They stay in your organization.`;

const seenOf = ({ memberCount: seenMembers, lastAddedAt }: Group) => ({
  seenMembers,
  seenLastAddedAt: lastAddedAt ?? ('none' as const),
});

function useDelete({ group, changes, onLeaving }: DeleteSectionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** The group as the last answer gave it, when other people were in it than the question said. */
  const [moved, setMoved] = useState<Group | null>(null);
  const asked = moved ?? group;
  const ask = (isOpen: boolean): void => {
    setMoved(null);
    setOpen(isOpen);
  };
  const confirm = async (): Promise<void> => {
    onLeaving(true);
    const result = await changes.run('delete', () => deleteGroupAction(group.id, seenOf(asked)));
    if (result?.kind === 'deleted') {
      router.push(`${GROUPS_PATH}?deleted=1`);
      return;
    }
    onLeaving(false);
    if (result?.kind === 'moved') {
      setMoved(result.group);
      return;
    }
    ask(false);
    if (result?.kind === 'refused') {
      changes.say(problemMessage('delete', result));
    }
  };
  return { open, ask, asked, isMoved: moved !== null, confirm };
}

/** Deletes the group for good, after asking. */
export function DeleteSection(props: DeleteSectionProps): JSX.Element {
  const { group, changes } = props;
  const { open, ask, asked, isMoved, confirm } = useDelete(props);
  return (
    <section>
      <S.QuietButton
        variant="tertiary"
        aria-disabled={changes.pending !== null || undefined}
        onClick={() => ask(changes.pending === null)}
      >
        Delete group
      </S.QuietButton>
      <ChangeMessage changes={changes} place="delete" />
      <ConfirmDialog
        open={open}
        tone="danger"
        title={`Delete ${group.name}?`}
        message={`${inIt(asked.memberCount)} The group cannot be brought back.`}
        confirmLabel="Delete group"
        loading={changes.pending === 'delete'}
        onClose={() => ask(false)}
        onConfirm={() => void confirm()}
        phone="sheet"
      >
        {isMoved && (
          <Notice tone="warning" role="alert">
            {MEMBERS_MOVED}
          </Notice>
        )}
      </ConfirmDialog>
    </section>
  );
}
