import { CheckCompanySignUpBody, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ApiFailure } from '../_api/call';
import {
  checkCode,
  confirmCompany,
  forgetSignUpProof,
  makeGoogleCompany,
  sendCode,
} from './actions';
import { forgetSignUp, keepSignUp, keptSignUp } from './kept';
import { problemOf, type Problem } from './problems';
import { useAddress } from './useAddress';

/**
 * `send` mails a code, `check` trades it for a proof, `confirm` makes the company. `google` makes it
 * at once, for an address Google has proved.
 */
type Job = 'send' | 'check' | 'confirm' | 'google';
export type SignUpStep = 'details' | 'code' | 'password';

interface Fields {
  name: string;
  email: string;
  password: string;
  code: string;
  id?: string;
  /** Takes the place of a right code. Never in an address, a log or anything a script can read. */
  proof?: string;
  /** The code was right before a reload. Only the server still has the proof. */
  checked?: boolean;
  /** Another code was sent. */
  again?: boolean;
  /** Nothing left to type. `existing`: they had an account, and the company waits for their sign-in. */
  created?: { signInPass?: string; existing?: true };
  problem?: Problem;
  /** With `wait`: how long, when the server said. */
  waitMinutes?: number;
  busy?: Job;
}
type Changes = Partial<Fields>;

const EMPTY: Fields = { name: '', email: '', password: '', code: '' };
const NO_PROOF = { proof: undefined, checked: false } as const;
const DETAILS = { id: undefined, ...NO_PROOF, code: '', again: false } as const;
const CODE_LENGTH = 6;

const minutesOf = ({ retryAfter }: ApiFailure): number | undefined =>
  retryAfter === undefined ? undefined : Math.ceil(retryAfter / 60);

/** Back to the screen where the problem can be put right. */
function refused(failure: ApiFailure, job: Job, slug: string): Changes {
  const problem = problemOf(failure);
  if (problem === 'slug' && RESERVED_COMPANY_SLUGS.has(slug)) {
    return { ...DETAILS, problem: 'reserved' };
  }
  if (problem === 'wait') {
    return { problem, waitMinutes: minutesOf(failure) };
  }
  if (problem === 'taken' || problem === 'name' || problem === 'slug' || problem === 'email') {
    return { ...DETAILS, problem };
  }
  // A proof that is too old cannot be used again, and neither can the code it came from.
  return problem === 'code' && job === 'confirm'
    ? { ...NO_PROOF, code: '', problem: 'old' }
    : { problem };
}

async function makeWithGoogle(name: string, slug: string): Promise<Changes> {
  const result = await makeGoogleCompany({ name, slug });
  return result.ok
    ? { created: { signInPass: result.data.signInPass }, email: result.data.email }
    : refused(result.failure, 'google', slug);
}

async function submit(job: Job, fields: Fields, slug: string): Promise<Changes> {
  const { name, email, id, code, proof, password } = fields;
  if (job === 'google') {
    return makeWithGoogle(name, slug);
  }
  if (job === 'send') {
    const result = await sendCode({ name, email, slug });
    return result.ok
      ? { id: result.data.id, code: '', again: id !== undefined }
      : refused(result.failure, job, slug);
  }
  if (job === 'check') {
    const result = await checkCode({ id, code }, { name, email, slug });
    if (!result.ok) {
      return refused(result.failure, job, slug);
    }
    const { data } = result;
    return 'proof' in data ? { proof: data.proof, code: '' } : { created: data, code: '' };
  }
  // Left out when it is skipped: an empty one would be refused.
  const result = await confirmCompany({ id, proof, ...(password ? { password } : {}) });
  return result.ok
    ? { created: result.data, password: '', proof: undefined }
    : refused(result.failure, job, slug);
}

const stepOf = ({ id, proof, checked }: Fields): SignUpStep => {
  if (id === undefined) {
    return 'details';
  }
  return proof !== undefined || checked ? 'password' : 'code';
};

const digitsOf = (text: string): string => text.replace(/\D/g, '').slice(0, CODE_LENGTH);
const isWhole = (code: string): boolean =>
  CheckCompanySignUpBody.shape.code.safeParse(code).success;

/** What is known already of someone who comes back from Google. */
export type Proven = Pick<Fields, 'email' | 'name'>;

type Address = ReturnType<typeof useAddress>;
type Update = (changes: Changes) => void;

/** This tab keeps which step it is on, so a reload stays there. */
function useKept(fields: Fields, address: Address, update: Update) {
  const restore = useEffectEvent(() => {
    const kept = keptSignUp();
    // Someone back from Google has begun anew.
    if (kept && !fields.email) {
      const { id, name, email, checked } = kept;
      address.edit(kept.slug);
      update({ id, name, email, checked });
    }
  });
  useEffect(() => restore(), []);
  return (changes: Changes): void => {
    const { name, email } = fields;
    const id = 'id' in changes ? changes.id : fields.id;
    if (changes.created || id === undefined) {
      forgetSignUp();
    } else if (changes.id || changes.proof || changes.problem === 'old') {
      keepSignUp({ id, name, email, slug: address.slug, checked: changes.proof !== undefined });
    }
  };
}

/** One request at a time. `typed` is what only just changed, which the fields hold one render later. */
function useRun(fields: Fields, address: Address, update: Update) {
  const sending = useRef(false);
  const remember = useKept(fields, address, update);
  return async (job: Job, typed: Changes = {}): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    update({ again: false, ...typed, busy: job });
    const changes = await submit(job, { ...fields, ...typed }, address.slug).catch((): Changes => ({
      problem: 'unavailable',
    }));
    if (changes.id || changes.problem === 'taken') {
      // A resend must ask for exactly the same address, even if a lookup was still in flight.
      address.edit(address.slug);
    }
    remember(changes);
    sending.current = false;
    update({ ...changes, busy: undefined });
  };
}

/** Keeps what is typed between the steps. The code and the password are kept nowhere else. */
export function useSignUp(proven?: Proven) {
  const [fields, setFields] = useState<Fields>({ ...EMPTY, ...proven });
  const address = useAddress(fields.name, !fields.id && !fields.busy);
  const update: Update = (changes) =>
    setFields((before) => ({ ...before, problem: undefined, ...changes }));
  const run = useRun(fields, address, update);
  const step = stepOf(fields);
  /** Six digits send themselves, typed, pasted or filled in by the phone. */
  const typeCode = (text: string): void => {
    const code = digitsOf(text);
    void (code !== fields.code && isWhole(code) ? run('check', { code }) : update({ code }));
  };
  const edit = (slug: string) => {
    address.edit(slug);
    update({});
  };
  const changeEmail = () => {
    if (step === 'password') {
      // Without an answer it runs out by itself.
      forgetSignUpProof(fields.id).catch(() => undefined);
    }
    forgetSignUp();
    update(DETAILS);
  };
  return { ...fields, step, address: { ...address, edit }, update, run, typeCode, changeEmail };
}

export type SignUpForm = ReturnType<typeof useSignUp>;
