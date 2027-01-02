'use client';

import { styled } from '@mui/material/styles';
import { Button, RowList } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useContext, useEffect, useState } from 'react';
import { accessEnded, nextChange, remindersFor, type Reminder } from '../../_home/due-reminders';
import { FrameTheme } from '../same-theme';

/** As wide as the cards above it: `.pane` in Paper's `ui.module.css`. Atlas has the same width. */
const HOME_WIDTH = 1200;

const Section = styled('section')(({ theme }) => ({
  width: '100%',
  maxWidth: HOME_WIDTH,
  // The panel of Room is in the middle, and as wide as its cards need.
  '&[data-dark]': { maxWidth: theme.breakpoints.values.sm },
  alignSelf: 'center',
  marginTop: theme.maker.space.xl,
  '& h2': {
    ...theme.typography.sectionTitle,
    fontFamily: 'inherit',
    margin: 0,
    marginBottom: theme.maker.space.md,
    color: theme.maker.scale.teal[700],
  },
  '& ul': {
    paddingInline: theme.maker.space.md,
    background: theme.maker.surface.card,
    border: `${theme.maker.borderWidth.default}px solid ${theme.maker.border.default}`,
    borderRadius: theme.maker.corner.container,
    gridTemplateColumns: 'minmax(0,1fr)',
  },
}));

const Course = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  fontWeight: theme.typography.fontWeightMedium,
  fontFamily: 'inherit',
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  color: theme.maker.text.primary,
  '& img': {
    width: theme.maker.space.xl * 3,
    aspectRatio: '8 / 5',
    objectFit: 'cover',
    borderRadius: theme.maker.corner.controlSm,
    background: theme.maker.scale.teal[50],
    [theme.breakpoints.down('sm')]: { display: 'none' },
  },
  '& time': {
    ...theme.typography.bodySm,
    fontFamily: 'inherit',
    display: 'block',
    textWrap: 'balance',
    color: theme.maker.text.secondary,
    '&[data-tone="late"]': { color: theme.maker.status.error.fg },
    '&[data-tone="soon"]': { color: theme.maker.status.warning.fg },
  },
  '&[data-dark] time[data-tone="late"]': { color: theme.maker.status.error.onDark },
  '&[data-dark] time[data-tone="soon"]': { color: theme.maker.scale.gold[200] },
}));

function useReminders(initial: number, courses: readonly Reminder[]) {
  const router = useRouter();
  const [time, setTime] = useState(initial);
  useEffect(() => {
    let timer: number;
    function refresh() {
      const now = Date.now();
      setTime(now);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, nextChange(courses, now));
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [courses]);

  function open(course: Reminder) {
    // A suspended tab can receive the click before its timer runs.
    const current = Date.now();
    if (accessEnded(course, current)) {
      setTime(current);
      return;
    }
    router.push(course.href);
  }
  return { rows: remindersFor(courses, time), open };
}

const title = 'Due soon or late';
function tone(days: number, late: boolean) {
  if (late) {
    return 'late';
  }
  return days <= 1 ? 'soon' : undefined;
}

interface Props {
  courses: readonly Reminder[];
  now: number;
}

/** Inside the same frame as Home, so company colors, language and the chosen look carry through. */
export function HomeReminders({ courses, now }: Props) {
  const dark = useContext(FrameTheme) === 'studio';
  const { rows, open } = useReminders(now, courses);
  if (rows.length === 0) {
    return null;
  }
  const items = rows.map((course, index) => ({
    key: course.id,
    title: (
      <Course data-dark={dark || undefined}>
        <img src={course.cover} alt="" loading="lazy" />
        <span>
          {course.title}
          <time dateTime={course.due} data-tone={tone(course.days, course.late)}>
            {course.description}
          </time>
        </span>
      </Course>
    ),
    badge: (
      <Button
        variant={index === 0 ? 'primary' : 'secondary'}
        aria-label={`${course.action} ${course.title}`}
        onClick={() => open(course)}
      >
        {course.action}
      </Button>
    ),
  }));
  return (
    <Section aria-label={title} data-dark={dark || undefined}>
      <h2>{title}</h2>
      <RowList items={items} />
    </Section>
  );
}
