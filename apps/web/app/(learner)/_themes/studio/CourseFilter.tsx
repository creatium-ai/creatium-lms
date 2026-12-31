import type { JSX } from 'react';
import ui from './ui.module.css';

export type Tab = 'to_do' | 'finished' | 'not_enrolled';

const TABS: readonly (readonly [Tab, string])[] = [
  ['to_do', 'To do'],
  ['finished', 'Finished'],
];
const WITH_OFFERS = [...TABS, ['not_enrolled', 'Not enrolled'] as const];

interface CourseFilterProps {
  tab: Tab;
  /** The company offers courses to enroll in, so there is one more choice. */
  hasOffers: boolean;
  onChange: (tab: Tab) => void;
}

export function CourseFilter({ tab, hasOffers, onChange }: CourseFilterProps): JSX.Element {
  return (
    <div className={ui.pills} role="group" aria-label="Show">
      {(hasOffers ? WITH_OFFERS : TABS).map(([each, label]) => (
        <button
          key={each}
          type="button"
          className={ui.pill}
          aria-pressed={tab === each}
          onClick={() => onChange(each)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

interface EmptyProps {
  tab: Tab;
  active: boolean;
  /** The server holds more courses than are listed, so nobody knows yet that there is nothing. */
  moreToLoad: boolean;
}

export function Empty({ tab, active, moreToLoad }: EmptyProps): JSX.Element {
  const nothing: Readonly<Record<Tab, string>> = {
    to_do: active ? 'New courses show here.' : 'Nothing to do right now.',
    finished: 'Courses you finish show here.',
    not_enrolled: 'You are enrolled in all of them.',
  };
  const isUnsure = moreToLoad && tab !== 'not_enrolled';
  return (
    <p className={ui.empty}>{isUnsure ? 'None among the courses shown so far.' : nothing[tab]}</p>
  );
}
