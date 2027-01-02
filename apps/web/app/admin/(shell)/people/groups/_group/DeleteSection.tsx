'use client';

import type { Group } from '@open-lms/contracts';
import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useState, type JSX } from 'react';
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

const LESSONS_OPEN = 'Lessons that are only for this group then open for everyone.';

const inIt = (count: number): string =>
  count === 0
    ? 'Nobody is in it.'
    : `${memberCount(count)} ${count === 1 ? 'is' : 'are'} in it. They stay in your organization.`;

/** A reply belongs to the group that was on screen when the delete was sent. */
function useGroupScope(groupId: string) {
  const scope = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const current = new AbortController();
    scope.current = current;
    return () => current.abort();
  }, [groupId]);
  return scope;
}

function useDelete({ group, changes, onLeaving }: DeleteSectionProps) {
  const router = useRouter();
  const scope = useGroupScope(group.id);
  const [question, setQuestion] = useState<{ group: Group; moved: boolean } | null>(null);
  const open = question?.group.id === group.id;
  const asked = question?.group ?? group;
  if (question && !open) {
    setQuestion(null);
  }
  const ask = (isOpen: boolean): void => {
    setQuestion(isOpen ? { group, moved: false } : null);
  };
  const confirm = async (): Promise<void> => {
    const active = scope.current;
    if (!open || active === null) {
      return;
    }
    const seen = { seenMembersHash: asked.membersHash };
    const result = await changes.run('delete', () => {
      onLeaving(true);
      return deleteGroupAction(asked.id, seen);
    });
    if (result === null || active.signal.aborted) {
      return;
    }
    if (result.kind === 'deleted') {
      router.push(`${GROUPS_PATH}?deleted=1`);
      return;
    }
    onLeaving(false);
    if (result.kind === 'moved') {
      setQuestion({ group: result.group, moved: true });
      return;
    }
    ask(false);
    changes.say(problemMessage('delete', result));
  };
  return { open, ask, asked, isMoved: question?.moved === true, confirm };
}

/** Deletes the group for good, after asking. */
export function DeleteSection(props: DeleteSectionProps): JSX.Element {
  const { changes } = props;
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
        title={`Delete ${asked.name}?`}
        message={`${inIt(asked.memberCount)} The group cannot be brought back. ${LESSONS_OPEN}`}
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
