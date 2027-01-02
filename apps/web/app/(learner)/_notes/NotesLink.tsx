'use client';

import type { JSX, ReactNode } from 'react';
import { ActionLink } from '../../admin/_ui/parts';
import { NOTES_PATH } from '../_ui/routes';
import styles from './all-notes.module.css';
import { NOTES_COPY as C } from './copy';

export const NotesLink = (): JSX.Element => <ActionLink href={NOTES_PATH}>{C.all}</ActionLink>;

/** The name of a page, with the way to the person's notes beside it. */
export const WithNotesLink = ({ children }: { children: ReactNode }): JSX.Element => (
  <div className={styles.head}>
    {children}
    <NotesLink />
  </div>
);
