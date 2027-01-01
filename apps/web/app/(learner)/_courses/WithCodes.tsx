'use client';

import type { JSX, ReactNode } from 'react';
import { CodesContext, type JoinWithCode } from './join-code';

interface Props {
  join: JoinWithCode;
  hasCodes: boolean;
  children: ReactNode;
}

/** Lets every look of the page ask for the code of a course. */
export const WithCodes = ({ join, hasCodes, children }: Props): JSX.Element => (
  <CodesContext value={{ join, hasCodes }}>{children}</CodesContext>
);
