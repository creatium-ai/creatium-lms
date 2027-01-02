'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import type { Audience } from '../_actions/assign';
import { useDue } from '../_due/useDue';
import { countCategoryAction, saveCategoryAction } from './actions';
import type { CountAnswer, Refused } from './change';
import { targetOf } from './model';

const UNREACHABLE = { kind: 'unreachable' } as const;

interface Choice {
  category: string | null;
  who: Audience | null;
  includeBelow: boolean;
}

const bodyOf = ({ category, who, includeBelow }: Choice) =>
  category === null || who === null ? null : { category, target: targetOf(who, includeBelow) };

/** `count` is null while nothing is counted yet. Only the answer for the latest choice is kept. */
function useCounted(opened: string | undefined) {
  const [choice, setChoice] = useState<Choice>({
    category: opened ?? null,
    who: null,
    includeBelow: true,
  });
  const [count, setCount] = useState<CountAnswer | null>(null);
  const turn = useRef(0);
  const choose = async (change: Partial<Choice>): Promise<void> => {
    const next = { ...choice, ...change };
    const body = bodyOf(next);
    turn.current += 1;
    const mine = turn.current;
    setChoice(next);
    setCount(null);
    if (body !== null) {
      const answer = await countCategoryAction(body).catch(() => UNREACHABLE);
      if (turn.current === mine) {
        setCount(answer);
      }
    }
  };
  return { choice, count, choose };
}

/** Choosing a category and who gets it: what it would do is counted first, then it can be saved. */
export function useAssignCategory(
  opened: string | undefined,
  onSaved: (category: string, who: string, created: boolean) => void,
) {
  const router = useRouter();
  const { choice, count, choose } = useCounted(opened);
  const due = useDue();
  const [failure, setFailure] = useState<Refused | null>(null);
  const [saving, setSaving] = useState(false);
  const body = bodyOf(choice);

  const save = async (): Promise<void> => {
    const by = due.read();
    if (saving || body === null || by === null) {
      return;
    }
    setSaving(true);
    setFailure(null);
    const sent = by.kind === 'none' ? body : { ...body, due: by };
    const answer = await unlessOld(saveCategoryAction(sent), UNREACHABLE);
    setSaving(false);
    if (answer?.kind === 'saved') {
      refreshAfterChange(router);
      onSaved(body.category, choice.who?.name ?? '', answer.created);
    } else if (answer !== null) {
      setFailure(answer);
    }
  };

  const change = (next: Partial<Choice>): void => {
    setFailure(null);
    void choose(next);
  };
  const chosen = body !== null;
  return { choice, count, due, failure, saving, chosen, choose: change, save };
}

export type AssignCategory = ReturnType<typeof useAssignCategory>;
