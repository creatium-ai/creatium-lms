'use client';

import { styled } from '@mui/material/styles';
import { Meter, SegmentedTabs } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { PHONE_CONTENT } from '../../../_list/styles';
import { percentSoFar, shareSoFar } from '../../../_ui/percent';
import { CoursePicture } from '../../courses/_cover/CoursePicture';
import { scoresIn } from '../../courses/_scores/score-words';
import { Scores } from '../../courses/_scores/Scores';
import { ListCard, PictureLine } from '../_list/row-styles';
import { NO_COURSES } from '../_copy/people';
import { splitCourses, type CourseTab, type SplitCourses } from './course-split';
import * as L from './layout';
import type { PersonCourseRow, PersonCoursesView } from './person-courses';
import { Small } from './styles';

const TITLE = 'Courses';
const PROBLEM = 'The courses could not be loaded. Reload to try again.';
const MORE = 'Only the newest courses are shown, so neither list is complete.';
const TABS: Readonly<Record<CourseTab, string>> = { todo: 'To do', done: 'Done' };
const NONE_IN: Readonly<Record<CourseTab, string>> = {
  todo: 'Nothing left to do.',
  done: 'No course is done yet.',
};
/** Where older courses were not read, all that is known of a list that is empty. */
const NONE_OF_NEWEST = 'None of their newest courses.';
const DRAFT = ', draft';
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
  const { title, state, share, scores, draft } = course;
  return (
    <CourseLine>
      <CoursePicture course={{ ...course, thumbnailUrl: null }} />
      <Name>
        {title}
        <Small>
          {STATE[state]}
          {draft ? DRAFT : null}
          {scores.length > 0 ? (
            <>
              {' '}
              • <Scores scores={scores} title={scoresIn(title)} inLine />
            </>
          ) : null}
        </Small>
      </Name>
      {state === 'not_started' ? null : (
        <>
          <Bar value={state === 'completed' ? share : shareSoFar(share)} />
          <Share>{state === 'completed' ? 100 : percentSoFar(share)}%</Share>
        </>
      )}
    </CourseLine>
  );
}

const Said = ({ children, role }: { children: string; role?: 'status' }): JSX.Element => (
  <Note>
    <Small role={role}>{children}</Small>
  </Note>
);

type Given = Extract<PersonCoursesView, { kind: 'given' }>;

function CourseList({ courses }: { courses: readonly PersonCourseRow[] }): JSX.Element {
  return (
    <List aria-label={TITLE}>
      {courses.map((course) => (
        <CourseRow key={course.id} course={course} />
      ))}
    </List>
  );
}

interface SwitchProps {
  split: SplitCourses;
  tab: CourseTab;
  onTab: (tab: CourseTab) => void;
  /** Not all of their courses are here, so the lists are not counted. */
  isCut: boolean;
  /** The list it switches. */
  controls: string;
}

function TabSwitch({ split, tab, onTab, isCut, controls }: SwitchProps): JSX.Element {
  const item = (value: CourseTab) => ({
    value,
    label: TABS[value],
    controls,
    ...(isCut ? {} : { count: split[value].length }),
  });
  return (
    <SegmentedTabs
      aria-label={TITLE}
      variant="segmented"
      items={[item('todo'), item('done')]}
      value={tab}
      onChange={(value) => onTab(value === 'done' ? 'done' : 'todo')}
    />
  );
}

/** Their courses in two lists. It opens on what is left or, where nothing is, on what is done. */
function SplitList({ view, title }: { view: Given; title: string }): JSX.Element {
  const panel = useId();
  const split = splitCourses(view.courses);
  const [tab, setTab] = useState<CourseTab>(split.todo.length > 0 ? 'todo' : 'done');
  const courses = split[tab];
  return (
    <>
      <L.BlockHead>
        <L.BlockTitle id={title}>{TITLE}</L.BlockTitle>
        <TabSwitch {...{ split, tab }} onTab={setTab} isCut={view.more} controls={panel} />
      </L.BlockHead>
      <ListCard id={panel} role="tabpanel" aria-label={TABS[tab]}>
        {courses.length > 0 ? (
          <CourseList courses={courses} />
        ) : (
          <Said>{view.more ? NONE_OF_NEWEST : NONE_IN[tab]}</Said>
        )}
      </ListCard>
      {view.more ? <Small>{MORE}</Small> : null}
    </>
  );
}

/** Why there is no list: they could not be read, or there are none. */
const noList = (view: PersonCoursesView): JSX.Element =>
  view.kind === 'problem' ? (
    <Said role="status">{PROBLEM}</Said>
  ) : (
    <Said>{view.more ? NONE_FOUND : `${NO_COURSES} yet.`}</Said>
  );

/** The courses a person has and how far they are in each. */
export function CoursesSection({ view }: { view: PersonCoursesView }): JSX.Element {
  const title = useId();
  return (
    <L.Block aria-labelledby={title}>
      {view.kind === 'given' && view.courses.length > 0 ? (
        <SplitList view={view} title={title} />
      ) : (
        <>
          <L.BlockTitle id={title}>{TITLE}</L.BlockTitle>
          <ListCard>{noList(view)}</ListCard>
        </>
      )}
    </L.Block>
  );
}
