'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { ChevronLeftIcon } from '@open-lms/maker-ui';
import { createContext, useContext, useState, type JSX, type ReactNode, type Ref } from 'react';
import { ACTIVITY_LABEL } from '../../../_api/link-activity';
import { ShellLink } from '../../../admin/_ui/parts';
import { LessonPartsProvider, type LessonBarProps } from '../../_course/look';
import { itemsOf } from '../../_course/outline-model';
import { MY_COURSES_PATH } from '../../_ui/routes';
import { Cover } from '../paper/Cover';
import { PHONE } from './CourseSearch';
import styles from './inside.module.css';
import player from './player.module.css';
import written from './written.module.css';

const Place = createContext<Ref<HTMLDivElement>>(null);

export function Back({
  href = MY_COURSES_PATH,
  title,
}: Partial<Pick<LessonBarProps, 'title' | 'href'>>): JSX.Element {
  return (
    <ShellLink
      className={styles.back}
      href={href}
      aria-label={href === MY_COURSES_PATH ? 'Back to Courses' : `Back to ${title}`}
    >
      <ChevronLeftIcon />
    </ShellLink>
  );
}

function practiceLabel(kind: 'coach' | 'roleplay', optional: boolean): string {
  const label = ACTIVITY_LABEL[kind];
  return optional ? `${label} · Optional` : label;
}

function Bar({ lesson, outline, href, title }: LessonBarProps): JSX.Element {
  const kind = lesson.activity ?? lesson.kind;
  const practice = kind === 'coach' || kind === 'roleplay';
  const items = outline ? itemsOf(outline) : [lesson];
  const place = useContext(Place);
  const required = items.filter((item) => !('optional' in item && item.optional));
  const at = required.findIndex(({ id }) => id === lesson.id);
  // Someone can have finished a course before it had a lesson.
  const count = at < 0 ? 'Optional' : `${at + 1} of ${required.length}`;
  return (
    <div className={styles.bar} data-single={items.length === 1} data-practice={practice}>
      <Back {...{ href, title }} />
      <p>{kind !== null && (practice ? practiceLabel(kind, at < 0) : count)}</p>
      <div ref={practice && items.length === 1 ? null : place} />
    </div>
  );
}

const parts = {
  Bar,
  Picture: Cover,
  listIcon: (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      <path d="M4 6h.1M9 6h11M4 12h.1M9 12h11M4 18h.1M9 18h11" />
    </svg>
  ),
  column: `${player.column} ${written.column}`,
  titleRow: player.titleRow,
  stage: player.stage,
  practice: player.practice,
  poster: player.poster,
};

/** Move only the curriculum into the bar. A running player stays mounted on rotation. */
export function Inside({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}): JSX.Element {
  const phone = useMediaQuery(PHONE);
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  return (
    <Place value={setSheet}>
      <LessonPartsProvider value={enabled && phone ? { ...parts, sheet } : {}}>
        {children}
      </LessonPartsProvider>
    </Place>
  );
}
