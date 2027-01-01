import { JOIN_CODE_DIGITS, type DomainJoinResponse } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { ApiFailure } from '../../_api/call';
import { problemOf, waitFor, ERROR, type Problem } from '../../start/problems';
import { useBack } from '../../start/useBack';
import { confirmJoin, requestJoin } from './actions';

type Job = 'send' | 'check';
interface Fields {
  email: string;
  code: string;
  id?: string;
  busy?: Job;
  problem?: Problem;
  notice?: string;
  again?: boolean;
  done?: DomainJoinResponse;
}

function refused(failure: ApiFailure): Partial<Fields> {
  const problem = problemOf(failure);
  if (problem === 'wait') {
    const seconds = failure.retryAfter;
    return { notice: waitFor(seconds && Math.ceil(seconds / 60)) };
  }
  if (problem === 'email' || problem === 'code') {
    return { problem };
  }
  return { notice: ERROR.unavailable };
}

async function submit(company: string, job: Job, { email, id, code }: Fields) {
  if (job === 'send') {
    const answer = await requestJoin(company, { email });
    return answer.ok ? { id: answer.data.id, code: '', again: !!id } : refused(answer.failure);
  }
  const answer = await confirmJoin(company, { id, code });
  return answer.ok ? { done: answer.data, code: '' } : refused(answer.failure);
}

/** Only the current page holds the address, request id and code. */
export function useJoin(company: string) {
  const [fields, set] = useState<Fields>({ email: '', code: '' });
  const sending = useRef(false);
  const update = (change: Partial<Fields>) =>
    set((current) => ({
      ...current,
      notice: undefined,
      problem: undefined,
      again: false,
      ...change,
    }));
  const run = async (job: Job) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    update({ busy: job });
    const answer = await submit(company, job, fields).catch(() => ({ notice: ERROR.unavailable }));
    sending.current = false;
    update({ ...answer, busy: undefined });
  };
  const changeEmail = () => update({ id: undefined, code: '' });
  const step = fields.id ? 'later' : 'first';
  useBack(fields.done ? 'done' : step, !!fields.busy, changeEmail);
  return {
    ...fields,
    run,
    changeEmail,
    typeEmail: (email: string) => update({ email }),
    typeCode: (text: string) =>
      update({ code: text.replace(/\D/g, '').slice(0, JOIN_CODE_DIGITS) }),
  };
}

export type JoinState = ReturnType<typeof useJoin>;
