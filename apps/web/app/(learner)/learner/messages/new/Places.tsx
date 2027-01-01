import type { MessagePlaces } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ShellLink } from '../../../../admin/_ui/parts';
import { MESSAGES_PATH } from '../../../_ui/routes';
import { MessagePage } from '../MessagePage';
import styles from '../messages.module.css';
import { NEW } from '../words';
import { placePath, type Place } from './place';

const BACK = { href: MESSAGES_PATH, label: 'Back to messages' };

function PlaceRow({ name, place }: { name: string; place: Place }): JSX.Element {
  return (
    <li>
      <ShellLink className={styles.row} href={placePath(place)}>
        <strong>{name}</strong>
      </ShellLink>
    </li>
  );
}

/** Where the person is known: the team, and each course. */
export function Places({ places: { courses, team } }: { places: MessagePlaces }): JSX.Element {
  const isEmpty = !team && courses.length === 0;
  return (
    <MessagePage title={NEW} back={BACK}>
      <p className={styles.soft}>
        {isEmpty
          ? 'You can write to people once you share a course or a team.'
          : 'Where do you know them from?'}
      </p>
      {isEmpty ? null : (
        <ul className={styles.rows}>
          {team ? <PlaceRow name="My team" place={{}} /> : null}
          {courses.map(({ id, title }) => (
            <PlaceRow key={id} name={title} place={{ courseId: id }} />
          ))}
        </ul>
      )}
    </MessagePage>
  );
}
