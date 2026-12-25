import { CompleteSetup, UNNAMED_ORGANISATION, type Setup } from '@open-lms/contracts';
import { useMemo, useRef, useState, type RefObject } from 'react';
import { z } from 'zod';
import { UNSURE_MESSAGE } from '../_ui/state-copy';
import { saveSetup, type SaveProblem } from './actions';
import { BRAND, COPY } from './copy';
import { useKeptDraft } from './useKeptDraft';

export interface NameDraft {
  field: RefObject<HTMLInputElement | null>;
  typed: string;
  bad: boolean;
  busy: boolean;
  problem: string | null;
  /** No answer came to the last try, so the name may be saved. */
  unsure: boolean;
  type: (name: string) => void;
  /** Saving was tried and failed. Skip keeps the name, so it can still be saved at the end. */
  notSaved: boolean;
  /** True once there is nothing left to save. */
  save: () => Promise<boolean>;
  /** Forgets a name that was only tried. */
  skip: () => void;
}

const LOST = { kind: 'unreachable' } as const;
/** Trying again cannot help with these. A name that is wrong is said at its field. */
const WORDS: Record<SaveProblem, string | null> = {
  name: null,
  company_changed: COPY.otherLms,
  refused: COPY.refused,
  conflict: BRAND.changed,
  unreachable: UNSURE_MESSAGE,
  failed: BRAND.failed,
};

/** Another LMS is open, or the name is wrong: the last page could not save it either. */
const MAY_WORK_LATER = new Set<string>(['refused', 'conflict', 'unreachable', 'failed']);

const typedFrom = ({ name }: Setup): string => (name === UNNAMED_ORGANISATION ? '' : name);

const rename = (
  company: string,
  { version }: Setup,
  names: { name: string; previousName: string },
) => saveSetup(company, { ...names, version, finish: false }).catch(() => LOST);

const isName = (name: string): boolean => CompleteSetup.shape.name.safeParse(name).success;

const Kept = z.object({
  owner: z.string(),
  typed: z.string(),
  tried: z.boolean().default(false),
  replaces: z.string().optional(),
});

/** A save that failed. */
interface Tried {
  /** The company's name when the new one was typed. Somebody may have changed it since. */
  replaces: string;
  /** They did, and the person was told: after a reload it is a choice to save over it. */
  isTold: boolean;
}

/** What is typed and not saved yet also stays through a reload. */
function useKeptName(owner: string, setup: Setup) {
  const saved = typedFrom(setup);
  const [typed, setTyped] = useState(saved);
  const [tried, setTried] = useState<Tried | null>(null);
  const isOpen = typed.trim() !== saved;
  const drafts = useMemo(() => {
    const replaces = tried?.isTold ? undefined : tried?.replaces;
    return isOpen ? [{ typed, tried: tried !== null, replaces }] : [];
  }, [isOpen, typed, tried]);
  const putBack = (kept: z.infer<typeof Kept>) => {
    setTyped(kept.typed);
    setTried(kept.tried ? { replaces: kept.replaces ?? setup.name, isTold: false } : null);
  };
  useKeptDraft({ key: 'open-lms.setup-name.v1', shape: Kept, owner, drafts, putBack });
  const notSaved = tried !== null && isOpen && isName(typed.trim());
  return { typed, setTyped, setTried, notSaved, replaces: tried?.replaces ?? setup.name };
}

/** A name that is wrong is said at its field, which takes the focus. */
function useBadName(field: RefObject<HTMLInputElement | null>) {
  const [bad, setBad] = useState(false);
  const refuse = () => {
    setBad(true);
    field.current?.focus();
  };
  return { bad, setBad, refuse };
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
  const { typed, setTyped, setTried, notSaved, replaces } = useKeptName(owner, setup);
  const { bad, setBad, refuse } = useBadName(field);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const save = async () => {
    const name = typed.trim();
    if (name === typedFrom(setup)) {
      return true;
    }
    if (!isName(name)) {
      refuse();
      return false;
    }
    setBusy(true);
    setProblem(null);
    const result = await rename(company, setup, { name, previousName: replaces });
    setBusy(false);
    const isTold = result.kind === 'conflict';
    setTried(MAY_WORK_LATER.has(result.kind) ? { replaces, isTold } : null);
    if (result.kind === 'saved') {
      onSaved(result.setup);
      return true;
    }
    setProblem(result.kind);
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
  const skip = () => type(notSaved ? typed : typedFrom(setup));
  const said = { problem: problem && WORDS[problem], unsure: problem === 'unreachable' };
  return { field, typed, bad, busy, ...said, notSaved, type, save, skip };
}
