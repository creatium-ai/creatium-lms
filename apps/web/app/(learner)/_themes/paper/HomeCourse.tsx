'use client';

import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { useSavedChoice } from '../../_courses/use-saved-choice';
import type { HomeCourse as Course, LearnerHome } from '../../_home/model';
import { NextDay } from '../../_learning/LockReason';
import { ChoiceDoubt } from '../_shared/ChoiceDoubt';
import { ChangeCourse } from './ChangeCourse';
import { Cover } from './Cover';
import styles from './home-course.module.css';
import { courseWords } from './home-words';
import ui from './ui.module.css';

/** A longer name is set smaller, so all of it fits. */
const LONG_NAME = 36;

/** The pressed link goes away with the menu, so the focus moves to the course that was picked. */
function useFocusOnChange(courseId: string): RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(courseId);
  useEffect(() => {
    if (shown.current !== courseId) {
      shown.current = courseId;
      title.current?.focus();
    }
  }, [courseId]);
  return title;
}

/** The card of the current module offers Upskill. A course without such a card offers it here. */
const offersUpskill = ({ state, modules }: Course): boolean =>
  state !== 'completed' && !modules?.some((module) => module.state === 'current');

function Ways({ course }: { course: Course }): JSX.Element {
  const { title, action, href, upskillHref } = course;
  return (
    <div className={styles.ways}>
      <ShellLink
        className={`${ui.button} ${styles.go}`}
        data-solid
        href={href}
        aria-label={`${action} ${title}`}
      >
        {action}
      </ShellLink>
      {offersUpskill(course) ? (
        <ShellLink
          className={`${ui.button} ${styles.go}`}
          href={upskillHref}
          aria-label={`Upskill in ${title}`}
        >
          Upskill
        </ShellLink>
      ) : null}
    </div>
  );
}

/** The course the person is on: its picture, how far they are, and the way to go on. */
export function HomeCourse({ home, course }: { home: LearnerHome; course: Course }): JSX.Element {
  const { id, title, cover, state, percent, opensAt } = course;
  const heading = useFocusOnChange(id);
  const { save, isUnsure } = useSavedChoice(home.keepsChoice === true);
  const words = home.hasFinishedAll ? 'You have finished all your courses' : courseWords(course);
  return (
    <section className={styles.course} aria-label="Active course" data-state={state}>
      <Cover title={title} picture={cover} />
      <div className={styles.about}>
        <div className={styles.name}>
          <h2 ref={heading} tabIndex={-1} data-long={title.length > LONG_NAME || undefined}>
            {title}
          </h2>
          <ChangeCourse
            courses={(home.courses ?? []).filter(({ closed }) => closed === undefined)}
            hasMore={home.hasMore}
            activeId={id}
            onPick={save}
          />
        </div>
        <p>{opensAt ? <NextDay iso={opensAt} /> : words}</p>
        <div className={styles.meter} aria-hidden="true">
          <i style={{ width: `${percent ?? 0}%` }} />
        </div>
        <Ways course={course} />
        <ChoiceDoubt isUnsure={isUnsure} className={styles.doubt} />
      </div>
    </section>
  );
}
