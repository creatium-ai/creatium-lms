'use client';

import type { JSX } from 'react';
import { ADMIN_HOME } from '../../../admin/_menu/menu';
import { ShellLink } from '../../../admin/_ui/parts';
import type { Coach } from '../../_home/model';
import { MY_COURSES_PATH } from '../../_ui/routes';
import { useSelf } from '../_shared/account-context';
import { Times } from '../_shared/pieces';
import { TalkButton } from './parts';
import styles from './no-courses.module.css';
import ui from './ui.module.css';

/** As many as a row holds on a wide screen. A phone shows two. */
const PLACES = 3;

interface NoCoursesProps {
  coach: Coach | null;
  /** They had courses and finished every one, and none is left to open. */
  hasFinishedAll?: boolean;
  hasHistory?: boolean;
}

/** Someone who gave no name goes by their email, which is no way to greet them. */
function useWelcome(): string {
  const [first = ''] = (useSelf()?.name.trim() ?? '').split(/\s+/);
  return first === '' || first.includes('@') ? 'Welcome' : `Welcome, ${first}`;
}

/** What a person with no course can do from here: talk to a connected coach, or give out courses. */
function Actions({ coach, hasHistory }: NoCoursesProps): JSX.Element | null {
  const isAdmin = useSelf()?.hasAdminAccess === true;
  const talks = coach !== null && coach.href !== null;
  if (!hasHistory && !talks && !isAdmin) {
    return null;
  }
  return (
    <div className={styles.actions}>
      {hasHistory ? (
        <ShellLink href={MY_COURSES_PATH} className={ui.button}>
          View my courses
        </ShellLink>
      ) : null}
      {talks ? <TalkButton coach={coach} className={ui.button} /> : null}
      {isAdmin ? (
        <ShellLink href={ADMIN_HOME} className={ui.button}>
          Open the admin area
        </ShellLink>
      ) : null}
    </div>
  );
}

/** Where the courses will stand. Only to look at. */
export const EmptyPlaces = (): JSX.Element => (
  <div className={styles.places} aria-hidden="true">
    <b>Your courses</b>
    <ul>
      <Times count={PLACES}>
        <li>
          <i />
          <s />
          <s />
        </li>
      </Times>
    </ul>
  </div>
);

/** A page with no course to show: a welcome beside the company's own picture, or the standard one. */
export function NoCourses({
  coach,
  hasFinishedAll = false,
  hasHistory = hasFinishedAll,
}: NoCoursesProps): JSX.Element {
  const welcome = useWelcome();
  return (
    <div className={styles.page} data-shows-picture>
      <section className={styles.top}>
        <div className={styles.picture} />
        <div className={styles.words}>
          <h2>{hasFinishedAll ? 'You have finished all your courses.' : welcome}</h2>
          {hasFinishedAll ? null : (
            <p>
              {hasHistory
                ? 'No courses are open right now.'
                : 'Your first course will show up here.'}
            </p>
          )}
          <Actions coach={coach} hasHistory={hasHistory} />
        </div>
      </section>
      {hasHistory ? null : <EmptyPlaces />}
    </div>
  );
}
