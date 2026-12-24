'use client';

import { createContext, useContext } from 'react';
import type { LearnerAccount, LearnerPerson } from '../types';

export const Account = createContext<LearnerAccount | null>(null);
export const Self = createContext<LearnerPerson | null>(null);

/** What the frame knows of the person beside their name; null when that is nothing. */
export const useAccount = (): LearnerAccount | null => useContext(Account);

/** Who is signed in, for a page that shows them. Null outside the frame. */
export const useSelf = (): LearnerPerson | null => useContext(Self);
