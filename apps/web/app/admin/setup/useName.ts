import { CompleteSetup, type Setup } from '@open-lms/contracts';
import { useRef, useState, type RefObject } from 'react';
import { saveSetup } from './actions';
import { BRAND } from './copy';

/** What an install calls its organisation until someone names it. */
const UNNAMED = 'My organisation';

export interface NameDraft {
  field: RefObject<HTMLInputElement | null>;
  typed: string;
  bad: boolean;
  busy: boolean;
  problem: string | null;
  type: (name: string) => void;
  /** True once there is nothing left to save. */
  save: () => Promise<boolean>;
  reset: () => void;
}

const FAILED = { kind: 'failed' } as const;

const typedFrom = ({ name }: Setup): string => (name === UNNAMED ? '' : name);

const rename = (company: string, { version }: Setup, name: string) =>
  saveSetup(company, { name, version, finish: false }).catch(() => FAILED);

/** The company's name on an install of its own. Saving it leaves setup open. */
export function useName(company: string, setup: Setup, onSaved: (setup: Setup) => void): NameDraft {
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState(typedFrom(setup));
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refuse = () => {
    setBad(true);
    field.current?.focus();
  };
  const save = async () => {
    const name = typed.trim();
    if (name === typedFrom(setup)) {
      return true;
    }
    if (!CompleteSetup.shape.name.safeParse(name).success) {
      refuse();
      return false;
    }
    setBusy(true);
    setProblem(null);
    const result = await rename(company, setup, name);
    setBusy(false);
    if (result.kind === 'saved') {
      onSaved(result.setup);
      return true;
    }
    setProblem(result.kind === 'name' ? null : BRAND.failed);
    if (result.kind === 'name') {
      refuse();
    }
    return false;
  };
  const type = (name: string) => {
    setTyped(name);
    setBad(false);
    setProblem(null);
  };
  return { field, typed, bad, busy, problem, type, save, reset: () => type(typedFrom(setup)) };
}
