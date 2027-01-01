'use client';

import type { MessagePeople } from '@open-lms/contracts';
import { SearchField } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { ShellLink } from '../../../../admin/_ui/parts';
import { NEW_MESSAGE_PATH, writeToPath } from '../../../_ui/routes';
import { MessagePage } from '../MessagePage';
import styles from '../messages.module.css';
import { nameOf } from '../words';
import { placePath, type Place } from './place';

const BACK = { href: NEW_MESSAGE_PATH, label: 'Back to courses and team' };
const LONGEST = 100;
const TYPING_MS = 400;

interface PeopleProps {
  title: string;
  asked: Place;
  found: MessagePeople;
}

export function People({ title, asked, found: { items, more } }: PeopleProps): JSX.Element {
  const router = useRouter();
  const { courseId, search = '' } = asked;
  const find = (text: string) =>
    router.replace(placePath({ courseId, search: text.trim() }), { scroll: false });
  return (
    <MessagePage title={title} back={BACK}>
      <SearchField
        aria-label="Search by name"
        placeholder="Search by name"
        defaultValue={search}
        maxLength={LONGEST}
        debounceMs={TYPING_MS}
        onChange={find}
      />
      <p role="status" className={styles.soft}>
        {items.length === 0 ? 'Nobody here to write to.' : null}
        {more ? 'These are the first people. Search to find others.' : null}
      </p>
      <ul className={styles.rows}>
        {items.map((person) => (
          <li key={person.id}>
            <ShellLink className={styles.row} href={writeToPath(person.id)}>
              <strong>{nameOf(person)}</strong>
              {person.leads ? (
                <span>{courseId === undefined ? 'Your manager' : 'Runs this course'}</span>
              ) : null}
            </ShellLink>
          </li>
        ))}
      </ul>
    </MessagePage>
  );
}
