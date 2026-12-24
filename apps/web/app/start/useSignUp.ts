import type { ConfirmCompanySignUpResponse } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { confirmCompany, sendCode } from './actions';
import { problemOf, type Problem } from './problems';
import { useAddress } from './useAddress';

type Job = 'send' | 'confirm';

interface Fields {
  name: string;
  email: string;
  password: string;
  code: string;
  id?: string;
  retryPassword?: boolean;
  editingEmail?: boolean;
  created?: ConfirmCompanySignUpResponse;
  problem?: Problem;
  busy?: Job;
}

const DETAILS = { id: undefined, code: '', retryPassword: false, editingEmail: false };

function refused(problem: Problem): Partial<Fields> {
  if (problem === 'taken') {
    return { ...DETAILS, problem };
  }
  if (problem === 'password') {
    return { problem, retryPassword: true, password: '' };
  }
  return { problem };
}

async function submit(job: Job, fields: Fields, slug: string): Promise<Partial<Fields>> {
  if (job === 'send') {
    const { name, email } = fields;
    const result = await sendCode({ name, email, slug });
    return result.ok ? { id: result.data.id, code: '' } : refused(problemOf(result.failure));
  }
  const { id, code, password } = fields;
  const result = await confirmCompany({ id, code, password });
  return result.ok
    ? { created: result.data, password: '', code: '' }
    : refused(problemOf(result.failure));
}

/** Only this component keeps the password between the two steps. */
export function useSignUp() {
  const sending = useRef(false);
  const [fields, setFields] = useState<Fields>({ name: '', email: '', password: '', code: '' });
  const address = useAddress(fields.name, !fields.id && !fields.busy);
  function update(changes: Partial<Fields>) {
    setFields((before) => ({ ...before, problem: undefined, ...changes }));
  }
  function edit(slug: string) {
    address.edit(slug);
    update({});
  }

  async function run(job: Job) {
    if (sending.current) {
      return;
    }
    sending.current = true;
    update({ busy: job });
    try {
      const changes = await submit(job, fields, address.slug);
      if (changes.id || changes.problem === 'taken') {
        // A resend must ask for exactly the same address, even if a lookup was still in flight.
        address.edit(address.slug);
      }
      update({ ...changes, busy: undefined });
    } catch {
      update({ problem: 'unavailable', busy: undefined });
    } finally {
      sending.current = false;
    }
  }

  return {
    ...fields,
    address: { ...address, edit },
    update,
    run,
    changeEmail: () => update({ ...DETAILS, editingEmail: true }),
  };
}

export type SignUpForm = ReturnType<typeof useSignUp>;
