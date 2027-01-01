import { type Group, type GroupMember, type GroupOfPerson } from '@open-lms/contracts';
import {
  type GroupDeletion,
  type GroupEditOutcome,
  type GroupMemberRecord,
  type GroupRecord,
  type GroupRefusal,
  type PersonGroupRecord,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';

export const NO_SUCH_GROUP = 'There is no such group';
export const NO_SUCH_PERSON = 'There is no such person';

/** The value, or 404: an id of another organisation is answered like one nobody has. */
export function foundOr<T>(value: T | undefined, message: string): T {
  if (value === undefined) {
    throw new ApiError('not_found', message);
  }
  return value;
}

export function refusalOf(refused: GroupRefusal | Exclude<GroupDeletion, 'deleted'>): ApiError {
  switch (refused) {
    case 'not_found':
      return new ApiError('not_found', NO_SUCH_GROUP);
    case 'name_taken':
      return new ApiError('conflict', 'A group with this name already exists', [
        { path: 'body.name', message: 'Another group has this name' },
      ]);
    case 'directory_path_taken':
      return new ApiError('conflict', 'This directory group is already linked', [
        { path: 'body.directoryPath', message: 'Another group uses this path' },
      ]);
    case 'not_manual':
      return new ApiError(
        'conflict',
        'A sync or a rule keeps this group, so it cannot be changed or deleted by hand',
      );
    case 'members_moved':
      return new ApiError('conflict', 'Other people are in this group by now. Look at it again.', [
        { path: 'seenMembersHash', message: 'These are not the people in it any more' },
      ]);
    case 'in_use':
      return new ApiError(
        'conflict',
        'This group is still in use, so it cannot be deleted. First delete the enrollment rules that use it, and take it off its learning paths.',
      );
  }
}

export const toGroup = (group: GroupRecord): Group => ({
  id: group.id,
  name: group.name,
  description: group.description,
  source: group.source,
  memberCount: group.memberCount,
  membersHash: group.membersHash,
  createdAt: group.createdAt.toISOString(),
  updatedAt: group.updatedAt.toISOString(),
});

/** Only a person who can change the link may see the directory path. */
export function groupDetail(group: GroupRecord, canManage: boolean): Group {
  const answer = toGroup(group);
  if (canManage && group.source === 'manual') {
    answer.directoryPath = group.directoryPath;
  }
  return answer;
}

export function groupOr(outcome: GroupEditOutcome): Group {
  if (!outcome.ok) {
    throw outcome.refused === 'changed_meanwhile'
      ? changedMeanwhile('this group', outcome.fields)
      : refusalOf(outcome.refused);
  }
  return groupDetail(outcome.group, true);
}

export const toMember = (member: GroupMemberRecord): GroupMember => ({
  id: member.id,
  email: member.email,
  displayName: member.displayName,
  status: member.status,
  sources: member.sources,
  addedAt: member.addedAt.toISOString(),
});

export const toGroupOfPerson = (group: PersonGroupRecord): GroupOfPerson => ({
  id: group.id,
  name: group.name,
  sources: group.sources,
  addedAt: group.addedAt.toISOString(),
});
