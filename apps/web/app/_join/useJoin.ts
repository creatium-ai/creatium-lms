import { CheckJoinBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { ApiFailure } from '../_api/call';
import { problemOf, type Problem } from '../start/problems';
import { checkJoinCode, sendJoinCode } from './actions';

type Job = 'send' | 'check';

interface Fields {
  email: string;
  code: string;
  id?: string;
  /** Another code was asked for. */
  again?: boolean;
  /** The link of their own. The page goes there, so the form stays busy. */
  token?: string;
  /** An admin decides. */
  waiting?: boolean;
  problem?: Problem;
  /** Every place of the company is taken. */
  full?: boolean;
  /** With `wait`: how long, when the server said. */
  waitMinutes?: number;
  busy?: Job;
}
type Changes = Partial<Fields>;

const CODE_LENGTH = 6;
const EMPTY: Fields = { email: '', code: '' };

function refused(failure: ApiFailure): Changes {
  if (failure.code === 'company_people_limit') {
    return { full: true };
  }
  const { retryAfter } = failure;
  return {
    problem: problemOf(failure),
    waitMinutes: retryAfter === undefined ? undefined : Math.ceil(retryAfter / 60),
  };
}

async function submit(job: Job, company: string, { email, id, code }: Fields): Promise<Changes> {
  if (job === 'send') {
    const result = await sendJoinCode({ company, email });
    return result.ok
      ? { id: result.data.id, code: '', again: id !== undefined }
      : refused(result.failure);
  }
  const result = await checkJoinCode({ id, code });
  if (!result.ok) {
    return refused(result.failure);
  }
  return 'token' in result.data ? { token: result.data.token } : { waiting: true };
}

const isWhole = (code: string): boolean => CheckJoinBody.shape.code.safeParse(code).success;

/** The address, then the code from the mail. One request at a time. */
export function useJoin(company: string) {
  const [fields, setFields] = useState<Fields>(EMPTY);
  const sending = useRef(false);
  const update = (changes: Changes): void =>
    setFields((before) => ({ ...before, problem: undefined, full: false, ...changes }));
  const run = async (job: Job, typed: Changes = {}): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    update({ again: false, ...typed, busy: job });
    const changes = await submit(job, company, { ...fields, ...typed }).catch((): Changes => ({
      problem: 'unavailable',
    }));
    // On the way to the next page nothing more is sent.
    sending.current = changes.token !== undefined;
    update({ ...changes, busy: sending.current ? job : undefined });
  };
  /** Six digits send themselves, typed, pasted or filled in by the phone. */
  const typeCode = (text: string): void => {
    const code = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    void (code !== fields.code && isWhole(code) ? run('check', { code }) : update({ code }));
  };
  const changeEmail = (): void => update({ id: undefined, code: '', again: false });
  return { ...fields, update, run, typeCode, changeEmail };
}

export type JoinForm = ReturnType<typeof useJoin>;
