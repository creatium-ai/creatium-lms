'use client';

import { styled } from '@mui/material/styles';
import { Meter } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { PHONE_CONTENT } from '../../../_list/styles';
import { percentSoFar, shareSoFar } from '../../../_ui/percent';
import { CoursePicture } from '../../courses/_cover/CoursePicture';
import { scoresIn } from '../../courses/_scores/score-words';
import { Scores } from '../../courses/_scores/Scores';
import { ListCard, PictureLine } from '../_list/row-styles';
import { NO_COURSES } from '../_copy/people';
import * as L from './layout';
import type { PersonCourseRow, PersonCoursesView } from './person-courses';
import { Small } from './styles';

const TITLE = 'Courses';
const PROBLEM = 'The courses could not be loaded. Reload to try again.';
const MORE = 'Only the newest courses are shown.';
/** Older ones were not looked at, so it is not said that there are none. */
const NONE_FOUND = 'None of their newest enrollments are current. Older ones are not shown here.';
const STATE: Readonly<Record<PersonCourseRow['state'], string>> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
};
const PICTURE = 72;

const CourseLine = styled(PictureLine)({
  gridTemplateColumns: `${PICTURE}px minmax(0, 1fr) 128px 44px`,
  gridTemplateAreas: '"picture name bar share"',
  minHeight: 76,
  // The pictures are the start of the rows here, so the lines run under them.
  '& + &::before': { left: 22 },
  '& > img': {
    gridArea: 'picture',
    width: PICTURE,
    height: 45,
    objectFit: 'cover',
    borderRadius: 12,
  },
  [PHONE_CONTENT]: {
    gridTemplateColumns: `${PICTURE}px minmax(0, 1fr) 44px`,
    gridTemplateAreas: '"picture name name" "bar bar share"',
    rowGap: 6,
    '& + &::before': { left: 0 },
  },
});

const Name = styled('div')(({ theme }) => ({
  ...theme.typography.label,
  gridArea: 'name',
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
}));

const Bar = styled(Meter)({ gridArea: 'bar' });

const Share = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  gridArea: 'share',
  textAlign: 'end',
  fontVariantNumeric: 'tabular-nums',
  color: theme.maker.text.primary,
}));

const List = styled('ul')({ margin: 0, padding: 0, listStyle: 'none' });
const Note = styled('div')({ padding: '20px 22px' });

function CourseRow({ course }: { course: PersonCourseRow }): JSX.Element {
  const { title, state, share, scores } = course;
  return (
    <CourseLine>
      <CoursePicture course={{ ...course, thumbnailUrl: null }} />
      <Name>
        {title}
        <Small>
          {STATE[state]}
          {scores.length > 0 ? (
            <>
              {' '}
              • <Scores scores={scores} title={scoresIn(title)} inLine />
            </>
          ) : null}
        </Small>
      </Name>
      <Bar value={state === 'completed' ? share : shareSoFar(share)} />
      <Share>{state === 'completed' ? 100 : percentSoFar(share)}%</Share>
    </CourseLine>
  );
}

const Said = ({ children, role }: { children: string; role?: 'status' }): JSX.Element => (
  <Note>
    <Small role={role}>{children}</Small>
  </Note>
);

function Shown({ view }: { view: PersonCoursesView }): JSX.Element {
  if (view.kind === 'problem') {
    return <Said role="status">{PROBLEM}</Said>;
  }
  if (view.courses.length === 0) {
    return <Said>{view.more ? NONE_FOUND : `${NO_COURSES} yet.`}</Said>;
  }
  return (
    <List aria-label={TITLE}>
      {view.courses.map((course) => (
        <CourseRow key={course.id} course={course} />
      ))}
    </List>
  );
}

/** The courses a person has and how far they are in each. */
export function CoursesSection({ view }: { view: PersonCoursesView }): JSX.Element {
  const title = useId();
  return (
    <L.Block aria-labelledby={title}>
      <L.BlockTitle id={title}>{TITLE}</L.BlockTitle>
      <ListCard>
        <Shown view={view} />
      </ListCard>
      {view.kind === 'given' && view.more && view.courses.length > 0 ? <Small>{MORE}</Small> : null}
    </L.Block>
  );
}
