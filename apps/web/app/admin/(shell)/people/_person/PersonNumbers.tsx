'use client';

import { styled } from '@mui/material/styles';
import type { PersonLearning } from '@open-lms/contracts';
import type { JSX, ReactNode } from 'react';
import { LAST_LEARNED, NEVER } from '../_copy/people';
import { ActiveDay } from '../_list/ActiveDay';

const COPY = {
  done: 'Courses done',
  inProgress: 'In progress',
  courses: 'Courses',
  none: 'None yet',
} as const;

const Numbers = styled('dl')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: `${theme.maker.space.sm}px ${theme.maker.space.xl}px`,
  margin: 0,
  minWidth: 0,
  // The three stay on one line on a small phone.
  [theme.breakpoints.down('sm')]: { columnGap: theme.maker.space.md },
}));

/** The value stands over its name for the eye; a screen reader hears the name first. */
const Fact = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column-reverse',
  justifyContent: 'flex-end',
  minWidth: 0,
  '& > dt': { ...theme.typography.caption, color: theme.maker.text.secondary },
  '& > dd': {
    ...theme.typography.sectionTitle,
    margin: 0,
    fontVariantNumeric: 'tabular-nums',
    color: theme.maker.scale.teal['700'],
    // As large as on a wide page, the three would need two lines.
    [theme.breakpoints.down('sm')]: { fontSize: 20 },
  },
}));

const One = ({ name, children }: { name: string; children: ReactNode }): JSX.Element => (
  <Fact>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </Fact>
);

function Courses({ given, done, inProgress }: PersonLearning): JSX.Element {
  if (given === 0) {
    return <One name={COPY.courses}>{COPY.none}</One>;
  }
  return (
    <>
      <One name={COPY.done}>{`${done} of ${given}`}</One>
      {inProgress === undefined ? null : <One name={COPY.inProgress}>{inProgress}</One>}
    </>
  );
}

/** What is asked first of a person: how many courses are done, how many begun, and since when. */
export function PersonNumbers({ learning }: { learning: PersonLearning }): JSX.Element {
  const { lastActiveAt } = learning;
  return (
    <Numbers>
      <Courses {...learning} />
      <One name={LAST_LEARNED}>
        {lastActiveAt === null ? NEVER : <ActiveDay at={lastActiveAt} />}
      </One>
    </Numbers>
  );
}
