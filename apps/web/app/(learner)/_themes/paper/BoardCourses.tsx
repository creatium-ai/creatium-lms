'use client';

import { useState, type JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { LearnerHome } from '../../_home/model';
import { MY_COURSES_PATH } from '../../_ui/routes';
import { boardOf, MOST_CARDS, type BoardFilter } from './board';
import { BoardCard } from './BoardCard';
import styles from './board-courses.module.css';
import ui from './ui.module.css';

const CHOICES: readonly (readonly [BoardFilter, string])[] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['completed', 'Completed'],
];
const NOTHING: Readonly<Record<BoardFilter, string>> = {
  all: 'Nothing to do right now.',
  in_progress: 'Nothing in progress right now.',
  completed: 'Courses you finish show here.',
};

interface TabsProps {
  shown: BoardFilter;
  onShow: (shown: BoardFilter) => void;
}

const Tabs = ({ shown, onShow }: TabsProps): JSX.Element => (
  <div className={styles.tabs} role="group" aria-label="Show">
    {CHOICES.map(([choice, label]) => (
      <button
        key={choice}
        type="button"
        aria-pressed={shown === choice}
        onClick={() => onShow(choice)}
      >
        {label}
      </button>
    ))}
  </div>
);

/** The person's courses, a page of them at most. The page with all courses has the rest. */
export function BoardCourses(props: Pick<LearnerHome, 'courses' | 'hasMore'>): JSX.Element {
  const [shown, setShown] = useState<BoardFilter>('all');
  const courses = boardOf(props.courses ?? [], shown);
  const nothing = props.hasMore ? 'None among your latest courses.' : NOTHING[shown];
  return (
    <section className={styles.courses} aria-labelledby="home-courses">
      <div className={styles.head}>
        <h2 id="home-courses">Your courses</h2>
        <Tabs shown={shown} onShow={setShown} />
      </div>
      {courses.length === 0 ? (
        <p className={ui.empty} role="status">
          {nothing}
        </p>
      ) : (
        <ul className={styles.cards} aria-label="Your courses">
          {courses.slice(0, MOST_CARDS).map((course) => (
            <BoardCard key={course.id} course={course} />
          ))}
        </ul>
      )}
      {props.hasMore || courses.length > MOST_CARDS ? (
        <ShellLink className={styles.all} href={MY_COURSES_PATH}>
          See all
        </ShellLink>
      ) : null}
    </section>
  );
}
