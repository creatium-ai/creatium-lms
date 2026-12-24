import { CheckCompanySignUpBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { checkCode, confirmCompany, sendCode } from './actions';
import { problemOf, type Problem } from './problems';
import { useAddress } from './useAddress';

/** `send` mails a code, `check` trades it for a proof, `confirm` makes the company. */
type Job = 'send' | 'check' | 'confirm';
export type SignUpStep = 'details' | 'code' | 'password';

interface Fields {
  name: string;
  email: string;
  password: string;
  code: string;
  id?: string;
  /** Takes the place of a right code. Kept here only: never in an address, a log or storage. */
  proof?: string;
  /** Another code was sent. */
  again?: boolean;
  /** Nothing left to type. `existing`: they had an account, and the company waits for their sign-in. */
  created?: { signInPass?: string; existing?: true };
  problem?: Problem;
  busy?: Job;
}
type Changes = Partial<Fields>;

const EMPTY: Fields = { name: '', email: '', password: '', code: '' };
const DETAILS = { id: undefined, proof: undefined, code: '', again: false } as const;
const CODE_LENGTH = 6;

/** Back to the screen where the problem can be put right. */
function refused(problem: Problem, job: Job): Changes {
  if (problem === 'taken' || problem === 'name' || problem === 'slug' || problem === 'email') {
    return { ...DETAILS, problem };
  }
  // A proof that is too old cannot be used again, and neither can the code it came from.
  return problem === 'code' && job === 'confirm'
    ? { proof: undefined, code: '', problem: 'old' }
    : { problem };
}

async function submit(job: Job, fields: Fields, slug: string): Promise<Changes> {
  const { name, email, id, code, proof, password } = fields;
  if (job === 'send') {
    const result = await sendCode({ name, email, slug });
    return result.ok
      ? { id: result.data.id, code: '', again: id !== undefined }
      : refused(problemOf(result.failure), job);
  }
  if (job === 'check') {
    const result = await checkCode({ id, code }, { name, email, slug });
    if (!result.ok) {
      return refused(problemOf(result.failure), job);
    }
    const { data } = result;
    return 'proof' in data ? { proof: data.proof, code: '' } : { created: data, code: '' };
  }
  // Left out when it is skipped: an empty one would be refused.
  const result = await confirmCompany({ id, proof, ...(password ? { password } : {}) });
  return result.ok
    ? { created: result.data, password: '', proof: undefined }
    : refused(problemOf(result.failure), job);
}

const stepOf = ({ id, proof }: Fields): SignUpStep => {
  if (id === undefined) {
    return 'details';
  }
  return proof === undefined ? 'code' : 'password';
};

const digitsOf = (text: string): string => text.replace(/\D/g, '').slice(0, CODE_LENGTH);
const isWhole = (code: string): boolean =>
  CheckCompanySignUpBody.shape.code.safeParse(code).success;

/** Only this component keeps what is typed between the steps. */
export function useSignUp() {
  const sending = useRef(false);
  const [fields, setFields] = useState<Fields>(EMPTY);
  const address = useAddress(fields.name, !fields.id && !fields.busy);
  const update = (changes: Changes) =>
    setFields((before) => ({ ...before, problem: undefined, ...changes }));

  /** `typed` is what only just changed, which the fields hold one render later. */
  const run = async (job: Job, typed: Changes = {}): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    update({ ...typed, busy: job });
    const changes = await submit(job, { ...fields, ...typed }, address.slug).catch((): Changes => ({
      problem: 'unavailable',
    }));
    if (changes.id || changes.problem === 'taken') {
      // A resend must ask for exactly the same address, even if a lookup was still in flight.
      address.edit(address.slug);
    }
    sending.current = false;
    update({ ...changes, busy: undefined });
  };
  /** Six digits send themselves, typed, pasted or filled in by the phone. */
  const typeCode = (text: string): void => {
    const code = digitsOf(text);
    void (code !== fields.code && isWhole(code) ? run('check', { code }) : update({ code }));
  };
  const edit = (slug: string) => {
    address.edit(slug);
    update({});
  };
  return {
    ...fields,
    step: stepOf(fields),
    address: { ...address, edit },
    update,
    run,
    typeCode,
    changeEmail: () => update(DETAILS),
  };
}

export type SignUpForm = ReturnType<typeof useSignUp>;
