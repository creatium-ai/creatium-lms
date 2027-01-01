'use client';

import type { JSX } from 'react';
import { ADMIN_HOME } from '../../../admin/_menu/menu';
import { ShellLink } from '../../../admin/_ui/parts';
import type { Coach } from '../../_home/model';
import { MY_COURSES_PATH } from '../../_ui/routes';
import { useHasCodes } from '../../_courses/join-code';
import { useSelf } from '../_shared/account-context';
import { HaveCode } from '../_shared/JoinCode';
import { EmptyCard, TalkButton } from './parts';
import styles from './no-courses.module.css';
import ui from './ui.module.css';

interface NoCoursesProps {
  coach: Coach | null;
  /** They had courses and finished every one, and none is left to open. */
  hasFinishedAll?: boolean;
  hasHistory?: boolean;
}

/** Someone who gave no name goes by their email, which is no way to greet them. */
export function useWelcome(): string {
  const [first = ''] = (useSelf()?.name.trim() ?? '').split(/\s+/);
  return first === '' || first.includes('@') ? 'Welcome' : `Welcome, ${first}`;
}

export function useAdminAction(
  hasHistory?: boolean,
): { href: string; label: string; add?: true } | null {
  const self = useSelf();
  if (!self?.hasAdminAccess) {
    return null;
  }
  return !hasHistory && self.canAssignCourses
    ? { href: '/admin/courses', label: 'Add a course', add: true }
    : { href: ADMIN_HOME, label: 'Open the admin area' };
}

/** What a person with no course can do from here: talk to a connected coach, or give out courses. */
function Actions({ coach, hasHistory }: NoCoursesProps): JSX.Element | null {
  const admin = useAdminAction(hasHistory);
  const talks = coach !== null && coach.href !== null;
  const hasCodes = useHasCodes();
  if (!hasHistory && !talks && !admin && !hasCodes) {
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
      {admin ? (
        <ShellLink href={admin.href} className={ui.button}>
          {admin.label}
        </ShellLink>
      ) : null}
      <HaveCode className={ui.button} />
    </div>
  );
}

export const EmptyPlaces = (): JSX.Element => (
  <section className={styles.places} aria-label="Your courses">
    <b>Your courses</b>
    <EmptyCard
      icon="courses"
      title="No courses yet"
      text="They show up here as soon as you get one."
    />
  </section>
);

/** For someone who never had a course: one card, which says so once. */
function NoneAssigned({ coach }: Pick<NoCoursesProps, 'coach'>): JSX.Element {
  const welcome = useWelcome();
  const canAdd = useAdminAction()?.add;
  return (
    <div className={styles.page} data-shows-picture data-empty>
      <section className={styles.top}>
        <div className={styles.picture} />
        <div className={styles.words}>
          <span>{welcome}</span>
          <h2>No courses yet</h2>
          <p>
            {canAdd
              ? 'Assign yourself a course to see it here.'
              : 'Your courses show up here once they are assigned to you.'}
          </p>
          <Actions coach={coach} />
        </div>
      </section>
    </div>
  );
}

/** A page with no course to show: a welcome beside the company's own picture, or the standard one. */
export function NoCourses({
  coach,
  hasFinishedAll = false,
  hasHistory = hasFinishedAll,
}: NoCoursesProps): JSX.Element {
  const welcome = useWelcome();
  if (!hasHistory) {
    return <NoneAssigned coach={coach} />;
  }
  return (
    <div className={styles.page} data-shows-picture>
      <section className={styles.top}>
        <div className={styles.picture} />
        <div className={styles.words}>
          <h2>{hasFinishedAll ? 'You have finished all your courses.' : welcome}</h2>
          {hasFinishedAll ? null : <p>No courses are open right now.</p>}
          <Actions coach={coach} hasHistory={hasHistory} />
        </div>
      </section>
    </div>
  );
}
