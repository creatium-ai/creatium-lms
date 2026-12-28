import { type AuditVia } from './audit-actor.js';
import { id, oneOf } from './audit-roles.js';
import { ASSISTANTS } from './schema/waiting-changes.js';

export type ChangeWaiting = { changeId: string };

/** The record names whoever decided. This is where the change came from. */
export type ChangeDecided = {
  changeId: string;
  assistant: AuditVia;
  /** Not there when that person is deleted. */
  askedBy?: string;
};

const waiting = ({ changeId }: ChangeWaiting): ChangeWaiting => ({ changeId: id(changeId) });

const decided = ({ changeId, assistant, askedBy }: ChangeDecided): ChangeDecided => ({
  changeId: id(changeId),
  assistant: oneOf(ASSISTANTS, assistant, 'an assistant'),
  ...(askedBy !== undefined && { askedBy: id(askedBy) }),
});

export interface WaitingChangeAudit {
  'course.change_waiting': ChangeWaiting;
  'course.change_applied': ChangeDecided;
  'course.change_discarded': ChangeDecided;
}

export const WAITING_CHANGE_DETAILS = {
  'course.change_waiting': waiting,
  'course.change_applied': decided,
  'course.change_discarded': decided,
};

export const WAITING_CHANGE_TARGETS = {
  'course.change_waiting': 'course',
  'course.change_applied': 'course',
  'course.change_discarded': 'course',
} as const satisfies Record<keyof WaitingChangeAudit, string>;
