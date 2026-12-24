'use client';

import { createContext, useContext, type JSX, type ReactNode } from 'react';

/** `pictures`: a lesson has its picture and its course beside it. `plain`: only words and buttons. */
type LessonLook = 'pictures' | 'plain';

const LookContext = createContext<LessonLook>('pictures');

/** Around the lessons of a theme that shows them without pictures. */
export const PlainLessons = ({ children }: { children: ReactNode }): JSX.Element => (
  <LookContext value="plain">{children}</LookContext>
);

export const useIsPlain = (): boolean => useContext(LookContext) === 'plain';
