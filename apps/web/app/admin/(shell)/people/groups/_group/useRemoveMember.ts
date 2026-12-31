'use client';

import type { Group, GroupMembersRemoved } from '@open-lms/contracts';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { isFocusLost } from '../../../../_ui/focus-lost';
import { nameOf } from '../../_copy/people';
import { removeMembersAction } from '../_actions/actions';
import { REMOVE_COPY } from '../_copy/groups';
import { problemMessage } from './ChangeMessage';
import type { MemberRow, MembersView } from './load';
import { canRemove, type GroupAbilities } from './rules';
import type { GroupChanges, Message } from './useGroupChanges';

function messageOf(outcome: GroupMembersRemoved, name: string): Message {
  const place = 'members';
  if (outcome.removed.length > 0) {
    return { place, tone: 'done', text: REMOVE_COPY.removed(name) };
  }
  if (outcome.stillMembers[0]?.sources.includes('directory')) {
    return { place, tone: 'problem', text: REMOVE_COPY.directory(name) };
  }
  return outcome.stillMembers.length > 0
    ? { place, tone: 'problem', text: REMOVE_COPY.still(name) }
    : { place, tone: 'done', text: REMOVE_COPY.absent(name) };
}

export interface RemoveMember {
  open: boolean;
  /** Who the dialog is about; kept while it closes so its words do not flip. */
  name: string;
  ask: (member: MemberRow) => void;
  close: () => void;
  confirm: () => void;
}

/**
 * The menu goes with the person it removed, and focus would go with it. Once the list
 * is drawn without it, focus moves to the list, so a keyboard user keeps their place.
 */
function useFocusKept(list: RefObject<HTMLElement | null>, shown: unknown, open: boolean) {
  const removed = useRef(false);
  useEffect(() => {
    if (removed.current && !open && isFocusLost()) {
      removed.current = false;
      list.current?.focus();
    }
  }, [list, shown, open]);
  return removed;
}

export interface RemoveMemberOptions {
  group: Group;
  abilities: GroupAbilities;
  changes: GroupChanges;
  /** The list, which can take focus, and the rows it shows. */
  list: RefObject<HTMLElement | null>;
  shown: MembersView;
}

interface RemovalQuestion {
  groupId: string;
  member: MemberRow;
  open: boolean;
  invalidated?: true;
}

function canStillRemove(
  { group, shown, abilities }: RemoveMemberOptions,
  asked: RemovalQuestion | null,
): boolean {
  if (asked?.groupId !== group.id || shown.kind !== 'rows') {
    return false;
  }
  const current = shown.rows.find(({ id }) => id === asked.member.id);
  return current !== undefined && canRemove(abilities, current.sources);
}

function useRemovalQuestion(options: RemoveMemberOptions) {
  const { group, changes } = options;
  const [asked, setAsked] = useState<RemovalQuestion | null>(null);
  const sameGroup = asked?.groupId === group.id;
  const allowed = canStillRemove(options, asked);
  // An already-sent removal still has an answer coming, even if the row went away.
  const open = Boolean(asked?.open && sameGroup && (allowed || changes.pending === 'members'));
  if (asked?.open && !open) {
    setAsked({ ...asked, open: false, invalidated: true });
  }
  return {
    asked,
    allowed,
    open,
    ask: (member: MemberRow) => {
      if (changes.pending === null) {
        setAsked({ groupId: group.id, member, open: true });
      }
    },
    close: () => setAsked((current) => current && { ...current, open: false }),
  };
}

/** Removing one member: asks first, then says what became of it. */
export function useRemoveMember(options: RemoveMemberOptions): RemoveMember {
  const { group, changes, list, shown } = options;
  const { asked, allowed, open, ask, close } = useRemovalQuestion(options);
  const removed = useFocusKept(list, shown, open);
  const name = asked === null ? '' : nameOf(asked.member);
  const invalidated = asked?.invalidated === true;
  useEffect(() => {
    if (invalidated && isFocusLost()) {
      list.current?.focus();
    }
  }, [invalidated, list]);
  const remove = async (member: MemberRow): Promise<void> => {
    const result = await changes.run('members', () => removeMembersAction(group.id, [member.id]));
    removed.current = result?.kind === 'removed';
    if (result?.kind === 'removed') {
      changes.say(messageOf(result.outcome, nameOf(member)));
    } else if (result?.kind === 'refused') {
      changes.say(problemMessage('members', result));
    }
    close();
  };
  return {
    open,
    name,
    ask,
    close,
    confirm: () => {
      if (open && allowed && asked !== null) {
        void remove(asked.member);
      }
    },
  };
}
