import type { JSX } from 'react';
import styles from './board-courses.module.css';

interface CourseTabsProps<Choice extends string> {
  choices: readonly (readonly [Choice, string])[];
  shown: Choice;
  onShow: (shown: Choice) => void;
}

/** Which courses to show, on the home and on the page with all of them. */
export function CourseTabs<Choice extends string>(props: CourseTabsProps<Choice>): JSX.Element {
  const { choices, shown, onShow } = props;
  return (
    <div className={styles.tabs} role="group" aria-label="Show">
      {choices.map(([choice, label]) => (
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
}
