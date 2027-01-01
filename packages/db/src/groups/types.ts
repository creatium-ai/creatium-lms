import { type users } from '../schema.js';

export interface GroupRecord {
  id: string;
  name: string;
  description: string | null;
  /** `manual`, or the sync or rule that owns the group. */
  source: string;
  /** People in the group, each counted once, deactivated people included. */
  memberCount: number;
  /** Stands for exactly these people, whoever holds them there. Only read for one group. */
  membersHash?: string;
  /** Only for one group. A null path means no link. */
  directoryPath?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Where a page ended: the sort key the database gave the last row, and the row's id. */
export interface GroupListPosition {
  sortName: string;
  id: string;
}

export interface GroupFilter {
  search?: string;
  /** Only the groups this keeps, such as `manual`. */
  source?: string;
  limit: number;
  after?: GroupListPosition;
}

export interface GroupPage {
  groups: GroupRecord[];
  next: GroupListPosition | null;
}

export interface NewGroup {
  name: string;
  description?: string | null;
}

export interface NewGroupByHand extends NewGroup {
  /** One for each press that makes a group, the same when it is sent again. */
  key?: string;
}

export interface GroupChanges {
  name?: string;
  description?: string | null;
  directoryPath?: string | null;
}

/**
 * `name_taken`: another group of the organisation has the name. `not_manual`: a sync or rule owns
 * the group. `in_use`: something else still points at it.
 */
export type GroupRefusal =
  'not_found' | 'name_taken' | 'directory_path_taken' | 'not_manual' | 'in_use';

export type GroupOutcome = { ok: true; group: GroupRecord } | { ok: false; refused: GroupRefusal };

/** `was`: what the sender saw. Left out, the changes are written whatever is there. */
export type GroupEdit = GroupChanges & { was?: GroupChanges };

/** `changed_meanwhile`: someone else changed these since the sender saw them. */
export type GroupEditOutcome =
  GroupOutcome | { ok: false; refused: 'changed_meanwhile'; fields: (keyof GroupChanges)[] };

/** `members_moved`: other people are in the group than the caller saw. */
export type GroupDeletion =
  'deleted' | 'members_moved' | Exclude<GroupRefusal, 'name_taken' | 'directory_path_taken'>;

export interface GroupMemberRecord {
  id: string;
  email: string;
  displayName: string | null;
  status: (typeof users.$inferSelect)['status'];
  /** Who holds the person in the group: `manual`, a rule, a sync. */
  sources: string[];
  addedAt: Date;
}

export interface GroupMemberPage {
  members: GroupMemberRecord[];
  next: GroupListPosition | null;
}

export type NotAddedReason = 'not_found' | 'deactivated';

export interface AddedMembers {
  /** A hand membership was written. */
  added: string[];
  /** Already held by hand; nothing was written. */
  alreadyMembers: string[];
  /** `not_found` is an id nobody in the organisation has, wherever else it may exist. */
  notAdded: { personId: string; reason: NotAddedReason }[];
}

export interface RemovedMembers {
  /** The hand membership is gone and nothing else holds the person. */
  removed: string[];
  /** Another writer still holds the person; their hand membership, if any, is gone. */
  stillMembers: { personId: string; sources: string[] }[];
  /** Nothing to remove, which is all there is to say about an id from another organisation. */
  notMembers: string[];
}

export interface PersonGroupRecord {
  id: string;
  name: string;
  sources: string[];
  addedAt: Date;
}

export interface PersonGroupPage {
  groups: PersonGroupRecord[];
  next: GroupListPosition | null;
}
