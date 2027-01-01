'use client';

import { createContext, useContext } from 'react';

/**
 * `requested` and `waitlisted`: the code was right, and the course asks first or is full. `wrong` says no more than that: the API does not tell why a code opens nothing.
 */
export type CodeAnswer =
  { courseId: string } | 'requested' | 'waitlisted' | 'wrong' | 'too_many' | 'failed' | 'refused';
/** With `courseId` the code has to be the one of that course. */
export type JoinWithCode = (code: string, courseId?: string) => Promise<CodeAnswer>;

interface Codes {
  join: JoinWithCode;
  /** Some course of the company can be joined with a code. It may be one that is not listed. */
  hasCodes: boolean;
}

/** Around the page with all courses. Anywhere else nobody is asked for a code. */
export const CodesContext = createContext<Codes | null>(null);

export const useHasCodes = (): boolean => useContext(CodesContext)?.hasCodes ?? false;
