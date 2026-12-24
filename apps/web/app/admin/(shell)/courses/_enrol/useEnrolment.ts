'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { enrolRoundAction } from '../_actions/actions';
import type { Candidate } from '../_actions/enrol';
import { useDue } from '../_due/useDue';
import { canRetry, enrolInRounds, type Enrolled } from './rounds';

export type Step =
  | { kind: 'choosing' }
  | { kind: 'running'; done: number; total: number }
  | { kind: 'finished'; results: Enrolled[] };

type Chosen = ReadonlyMap<string, Candidate>;

function withPeople(before: Chosen, people: readonly Candidate[], on: boolean): Chosen {
  const next = new Map(before);
  people.forEach((person) => (on ? next.set(person.id, person) : next.delete(person.id)));
  return next;
}

/** Who is chosen, and enrolling them. Choices outlive a search, so they are kept with names. */
export function useEnrolment(courseId: string) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Chosen>(new Map());
  const [step, setStep] = useState<Step>({ kind: 'choosing' });
  const due = useDue();
  const running = useRef(false);

  const choose = (people: readonly Candidate[], on: boolean) =>
    setChosen((before) => withPeople(before, people, on));

  const enrol = async (ids: readonly string[], settled: readonly Enrolled[] = []) => {
    const by = due.read();
    if (running.current || ids.length === 0 || by === null) {
      return;
    }
    running.current = true;
    const total = ids.length;
    setStep({ kind: 'running', done: 0, total });
    const results = await enrolInRounds(
      ids,
      (round) => enrolRoundAction(courseId, round, by.kind === 'none' ? undefined : by),
      (done) => setStep({ kind: 'running', done, total }),
    );
    running.current = false;
    setStep({ kind: 'finished', results: [...settled, ...results] });
    router.refresh();
  };

  return {
    chosen,
    step,
    due,
    choose,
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
