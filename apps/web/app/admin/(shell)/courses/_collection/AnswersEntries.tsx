'use client';

import { createContext, useContext } from 'react';

// Left out where nobody said so: then nothing is said about it either.
const Answers = createContext(true);

/** Tells the forms inside whether this person lets entries in, or someone else has to. */
export const AnswersEntries = Answers.Provider;

/** Whether what waits in a collection comes to this person. An author does not see it. */
export const useAnswersEntries = (): boolean => useContext(Answers);
