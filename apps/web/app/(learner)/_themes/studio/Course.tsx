'use client';

import { useState, type JSX } from 'react';
import { CourseNews } from '../../_announcements/CourseNews';
import { CourseAward } from '../../_certificates/CourseAward';
import { YourGroups } from '../../_course/YourGroups';
import { ITEM_KIND_LABEL } from '../../_courses/course-row';
import { AndAccess } from '../../_courses/AccessLine';
import { AndDueDay } from '../../_courses/DueDay';
import { LocalDate } from '../../_courses/LocalDate';
import { NextOpening } from '../../_learning/LockReason';
import { progressOf, type Course as CourseData } from '../../_learning/model';
import { CourseRow, type RowData } from './CourseRow';
import styles from './course.module.css';
import ui from './ui.module.css';

const isKind = (kind: string) => (row: RowData) => row.item.kind.startsWith(kind);

const TABS = [
  { key: 'all', label: 'All', empty: 'No lessons in this course yet', holds: () => true },
  {
    key: 'coaches',
    label: 'Coaches',
    empty: 'No coaches available for this course yet',
    holds: isKind(ITEM_KIND_LABEL.coach),
  },
  {
    key: 'roleplays',
    label: 'Roleplay',
    empty: 'No roleplays available for this course yet',
    holds: isKind(ITEM_KIND_LABEL.roleplay),
  },
] as const;

/** One flat list, with the name of a module over its first lesson. */
const rowsOf = (course: CourseData): RowData[] =>
  course.modules
    .flatMap(({ items, title, opensAfter, textBelow }) =>
      items.map((item, index) => ({
        ...{ item, opensAfter, module: index === 0 ? title : null },
        ...(index === items.length - 1 && { below: textBelow }),
      })),
    )
    .map((row, index) => ({ ...row, number: index + 1, isClosed: course.access?.ended }));

/** Completed is completed: what was added since then is there to open, not to catch up on. */
function Standing({ course }: { course: CourseData }): JSX.Element {
  const { done, total } = progressOf(course);
  const count = `${done} of ${total} done`;
  if (course.finishedOn !== null) {
    return (
      <p>
        Completed on <LocalDate iso={course.finishedOn} />
        {course.marked || done === total ? null : ` · ${count}`}
        <AndAccess access={course.access ?? null} />
      </p>
    );
  }
  const { due, overdue = false } = course;
  return (
    <p>
      {count}
      <AndDueDay due={due === null ? null : { at: due, overdue }} />
      <AndAccess access={course.access ?? null} />
    </p>
  );
}

type Tab = (typeof TABS)[number];

function Tabs({ tab, onPick }: { tab: Tab; onPick: (tab: Tab) => void }): JSX.Element {
  return (
    <div className={styles.tabs} role="group" aria-label="Show">
      {TABS.map((each) => (
        <button
          key={each.key}
          type="button"
          aria-pressed={each === tab}
          onClick={() => onPick(each)}
        >
          {each.label}
        </button>
      ))}
    </div>
  );
}

/** Everything in one course, in one list. */
export function Course({ course }: { course: CourseData }): JSX.Element {
  const [tab, setTab] = useState<Tab>(TABS[0]);
  const rows = rowsOf(course).filter(tab.holds);
  const whole = tab.key === 'all';
  const named = course.modules.length > 1 && whole;
  return (
    <div className={`${ui.pane} ${styles.course}`}>
      <header className={styles.head}>
        <div className={styles.name}>
          <h1>{course.title}</h1>
          <Standing course={course} />
          <YourGroups groups={course.groups} />
          <CourseNews line />
          <NextOpening course={course} />
          <CourseAward course={course} />
        </div>
        <Tabs tab={tab} onPick={setTab} />
      </header>
      {rows.length === 0 ? (
        <p className={styles.empty}>{tab.empty}</p>
      ) : (
        <ol className={styles.rows}>
          {rows.map((row) => (
            <CourseRow
              key={row.item.id}
              {...row}
              module={named ? row.module : null}
              withTexts={whole}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
