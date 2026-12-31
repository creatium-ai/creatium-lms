'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { enrolRoundAction } from '../_actions/actions';
import type { Candidate } from '../_actions/enrol';
import { useDue, type DueForm } from '../_due/useDue';
import { canRetry, enrolInRounds, type Enrolled } from './rounds';

export type Step =
  | { kind: 'choosing' }
  /** `isRetry`: from the results, so there is no form to come back to. */
  | { kind: 'running'; done: number; total: number; isRetry: boolean }
  | { kind: 'finished'; results: Enrolled[] };

type Chosen = ReadonlyMap<string, Candidate>;

function withPeople(before: Chosen, people: readonly Candidate[], on: boolean): Chosen {
  const next = new Map(before);
  people.forEach((person) => (on ? next.set(person.id, person) : next.delete(person.id)));
  return next;
}

/** Enrols people, one press at a time, and holds how far that is. */
function useSending(courseId: string, due: DueForm) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'choosing' });
  const running = useRef(false);

  const enrol = async (ids: readonly string[], settled: readonly Enrolled[] = []) => {
    const by = due.read();
    if (running.current || ids.length === 0 || by === null) {
      return;
    }
    running.current = true;
    const dated = by.kind !== 'none';
    const isRetry = step.kind === 'finished';
    const show = (done: number) => setStep({ kind: 'running', done, total: ids.length, isRetry });
    show(0);
    const results = await enrolInRounds(
      ids,
      (round) => enrolRoundAction(courseId, round, dated ? by : undefined),
      show,
      dated,
    );
    running.current = false;
    if (results === null) {
      setStep(step);
      return;
    }
    setStep({ kind: 'finished', results: [...settled, ...results] });
    refreshAfterChange(router);
  };
  return { step, enrol };
}

/** Who is chosen, and enrolling them. Choices outlive a search, so they are kept with names. */
export function useEnrolment(courseId: string) {
  const [chosen, setChosen] = useState<Chosen>(new Map());
  const due = useDue();
  const { step, enrol } = useSending(courseId, due);

  return {
    chosen,
    step,
    due,
    choose: (people: readonly Candidate[], on: boolean) =>
      setChosen((before) => withPeople(before, people, on)),
    clear: () => setChosen(new Map()),
    start: () => enrol([...chosen.keys()]),
    /** Sends again only those that can end differently; the others keep their answer. */
    retry: (results: readonly Enrolled[]) =>
      enrol(
        results.filter(canRetry).map(({ userId }) => userId),
        results.filter((result) => !canRetry(result)),
      ),
  };
}

export type Enrolment = ReturnType<typeof useEnrolment>;
