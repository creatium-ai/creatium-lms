'use client';

import { createContext } from 'react';

/** Whether the lessons of the course being changed open in order. Undefined where nothing says. */
export const LessonsInOrder = createContext<boolean | undefined>(undefined);
