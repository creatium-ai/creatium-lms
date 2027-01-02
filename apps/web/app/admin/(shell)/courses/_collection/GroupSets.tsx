'use client';

import type { GroupSetChoice } from '@open-lms/contracts';
import { createContext, useContext } from 'react';

// A course that is being made has no groups yet, so a form without this around it has none to offer.
const Sets = createContext<readonly GroupSetChoice[]>([]);

/** Gives the forms inside the sets of groups of this course. */
export const GroupSets = Sets.Provider;

export const useGroupSets = (): readonly GroupSetChoice[] => useContext(Sets);
