import 'server-only';
import { CompanyRegistrationBody, type ApproveJoinResponse } from '@open-lms/contracts';
import { z } from 'zod';
import {
  approveJoin,
  declineJoin,
  saveRegistration,
} from '../../../../../_api/company-registration';
import { changed, FAILED, reasonOf, type Refused } from './outcome';

export type SaveJoiningResult = { kind: 'saved' } | { kind: 'invalid' } | Refused;
export type AnswerJoinResult =
  { kind: 'approved'; mail: ApproveJoinResponse['mail'] } | { kind: 'declined' } | Refused;

const INVALID = { kind: 'invalid' } as const;
const Answer = z.object({ id: z.uuid(), yes: z.boolean() });

export async function saveJoining(input: unknown): Promise<SaveJoiningResult> {
  const body = CompanyRegistrationBody.safeParse(input);
  if (!body.success) {
    return INVALID;
  }
  const answer = await saveRegistration(body.data);
  if (!answer.ok) {
    const blocked = answer.kind === 'conflict' && answer.paths?.includes('blocked');
    return answer.kind === 'invalid'
      ? INVALID
      : reasonOf(answer, blocked ? 'joining_blocked' : 'joining_changed');
  }
  changed('joining by work email changed', String(answer.data.revision));
  return { kind: 'saved' };
}

/** A yes sends them an ordinary invite. A no only takes them off the list. */
export async function answerJoin(id: unknown, yes: unknown): Promise<AnswerJoinResult> {
  const asked = Answer.safeParse({ id, yes });
  if (!asked.success) {
    return FAILED;
  }
  const request = asked.data.id;
  if (!asked.data.yes) {
    const gone = await declineJoin(request);
    if (!gone.ok) {
      return reasonOf(gone, 'failed');
    }
    changed('request to join declined', request);
    return { kind: 'declined' };
  }
  const answer = await approveJoin(request);
  if (!answer.ok) {
    const isFull = answer.kind === 'conflict' && answer.companyLimit !== undefined;
    return reasonOf(answer, isFull ? 'no_places' : 'failed');
  }
  changed('request to join approved', request);
  return { kind: 'approved', mail: answer.data.mail };
}
