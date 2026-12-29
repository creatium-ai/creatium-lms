'use client';

import { useRef, useState } from 'react';
import type { Failure } from '../_actions/outcome';
import { FIELD_ERRORS } from '../_form/form-copy';
import { renameCategoryAction } from './actions';
import { notRenamed, RENAME_COPY as C } from './category-copy';
import type { CategoryInUse, Renamed, RenameResult } from './rename';
import { exactlyIn, inUseAs, looksTheSame, sameCategory } from './same-category';
import { useInUse } from './useInUse';

const UNREACHABLE = { kind: 'unreachable' } as const;

export type RenameEnd = { kind: 'renamed'; as: Renamed } | { kind: 'gone' };

interface RenameForm {
  category: string;
  onEnd: (end: RenameEnd) => void;
  onClose: () => void;
  onLost: (to: string, merge: boolean) => void;
}

/** What saving would do: to how many courses, and with which other category they become one. */
interface Effect {
  count: number;
  other: CategoryInUse | null;
}

function effectOf(inUse: CategoryInUse[] | null, category: string, name: string): Effect | null {
  const own = inUse?.find((one) => sameCategory(one.name, category));
  if (!inUse || !own) {
    return null;
  }
  const others = inUse.filter((one) => one !== own);
  // As in the API: one that only looks like both is not in the way of a tidier spelling.
  const find = looksTheSame(name, category) ? exactlyIn : inUseAs;
  const meant = find(
    others.map((one) => one.name),
    name,
  );
  return { count: own.count, other: others.find((one) => one.name === meant) ?? null };
}

/** The text in the field, and what is wrong with it until it is changed. */
function useName(category: string) {
  const [name, setName] = useState(category);
  const [error, setError] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  return {
    name,
    error,
    field,
    type: (text: string) => {
      setName(text);
      setError(undefined);
    },
    refuse: (text: string) => {
      setError(text);
      field.current?.focus();
    },
  };
}

interface Asked {
  from: string;
  to: string;
  merge?: true;
}

/** Sends one new name at a time. */
function useSending(take: (result: RenameResult, asked: Asked) => void) {
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const send = async (asked: Asked) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    const result = await renameCategoryAction(asked).catch((): RenameResult => UNREACHABLE);
    sending.current = false;
    setBusy(false);
    take(result, asked);
  };
  return { busy, send };
}

/** The new name of a category, what it would do, and sending it. */
export function useRenameForm({ category, onEnd, onClose, onLost }: RenameForm) {
  const { refuse, ...field } = useName(category);
  const [problem, setProblem] = useState<Failure | null>(null);
  const [inUse, setInUse] = useInUse();
  const effect = effectOf(inUse, category, field.name);

  const { busy, send } = useSending((result, asked) => {
    if (result.kind === 'unreachable' || result.kind === 'failed') {
      onLost(asked.to, asked.merge === true);
    }
    if (result.kind === 'renamed') {
      onEnd({ kind: 'renamed', as: result });
    } else if (result.kind === 'gone') {
      onEnd({ kind: 'gone' });
    } else if (result.kind === 'in_use') {
      setInUse(result.inUse);
    } else if (result.kind === 'invalid') {
      refuse(FIELD_ERRORS.category);
    } else {
      setProblem(result);
    }
  });

  const submit = () => {
    const to = field.name.trim();
    if (to === '') {
      refuse(C.needed);
    } else if (to === category) {
      onClose();
    } else {
      setProblem(null);
      void send({ from: category, to, ...(effect?.other ? { merge: true } : {}) });
    }
  };
  return { ...field, busy, submit, effect, problem: problem && notRenamed(problem) };
}
