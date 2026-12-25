import { CompleteSetup, UNNAMED_ORGANISATION, type Setup } from '@open-lms/contracts';
import { useMemo, useRef, useState, type RefObject } from 'react';
import { z } from 'zod';
import { saveSetup, type SaveProblem } from './actions';
import { BRAND, COPY } from './copy';
import { useKeptDraft } from './useKeptDraft';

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
/** Trying again cannot help with these. A name that is wrong is said at its field. */
const WORDS: Record<SaveProblem, string | null> = {
  name: null,
  company_changed: COPY.otherLms,
  refused: COPY.refused,
  conflict: BRAND.failed,
  failed: BRAND.failed,
};

const typedFrom = ({ name }: Setup): string => (name === UNNAMED_ORGANISATION ? '' : name);

const rename = (company: string, { version }: Setup, name: string) =>
  saveSetup(company, { name, version, finish: false }).catch(() => FAILED);

const Kept = z.object({ owner: z.string(), typed: z.string() });

/** What is typed and not saved yet also stays through a reload. */
function useKeptName(owner: string, saved: string) {
  const [typed, setTyped] = useState(saved);
  const drafts = useMemo(() => (typed.trim() === saved ? [] : [{ typed }]), [typed, saved]);
  const putBack = (kept: z.infer<typeof Kept>) => setTyped(kept.typed);
  useKeptDraft({ key: 'open-lms.setup-name.v1', shape: Kept, owner, drafts, putBack });
  return [typed, setTyped] as const;
}

interface Named {
  company: string;
  /** This person in this company. */
  owner: string;
  setup: Setup;
  onSaved: (setup: Setup) => void;
}

/** The company's name on an install of its own. Saving it leaves setup open. */
export function useName({ company, owner, setup, onSaved }: Named): NameDraft {
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useKeptName(owner, typedFrom(setup));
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
    setProblem(WORDS[result.kind]);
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
