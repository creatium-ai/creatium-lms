'use client';

import { SegmentedTabs } from '@open-lms/maker-ui';
import { useEffect, useId, useState, type JSX, type ReactNode } from 'react';
import * as S from './tab-styles';

export type CourseTab = 'course' | 'people' | 'details';

const COPY = { label: 'Parts of this course' } as const;
const TABS: readonly (readonly [CourseTab, string])[] = [
  ['course', 'Course'],
  ['people', 'People'],
  ['details', 'Details'],
];

export interface CourseTabsProps extends Readonly<Record<CourseTab, ReactNode>> {
  /** The one that is open when the page opens. */
  first: CourseTab;
  /** How many people have the course, said when it is known and there are any. */
  learners?: number | Promise<number | undefined>;
  /** Above the people: who asked for the course or waits for it. */
  requests?: ReactNode;
}

/** The number once it is there. A page that asks again keeps the last one meanwhile. */
function useCount(given: CourseTabsProps['learners']): number | undefined {
  const [count, setCount] = useState(typeof given === 'number' ? given : undefined);
  useEffect(() => {
    let isWanted = true;
    void Promise.resolve(given)
      .catch(() => undefined)
      .then((found) => {
        if (isWanted) {
          setCount(found);
        }
      });
    return () => {
      isWanted = false;
    };
  }, [given]);
  return count;
}

/**
 * The three parts of a course's page. All of them stay in the page, so a message or a module that
 * was opened is still there when someone comes back to its tab.
 */
export function CourseTabs({ first, learners, requests, ...parts }: CourseTabsProps): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState<CourseTab>(first);
  const count = useCount(learners);
  const items = TABS.map(([value, label]) => ({
    value,
    label,
    id: `${id}-${value}`,
    controls: `${id}-${value}-panel`,
    count: value === 'people' && count ? count : undefined,
  }));
  return (
    <div>
      <S.Row>
        <SegmentedTabs
          aria-label={COPY.label}
          items={items}
          value={open}
          onChange={(value) => setOpen(value as CourseTab)}
        />
      </S.Row>
      {TABS.map(([value]) => (
        <S.Panel
          key={value}
          role="tabpanel"
          id={`${id}-${value}-panel`}
          aria-labelledby={`${id}-${value}`}
          tabIndex={0}
          hidden={value !== open}
        >
          {value === 'people' ? requests : null}
          {parts[value]}
        </S.Panel>
      ))}
    </div>
  );
}
