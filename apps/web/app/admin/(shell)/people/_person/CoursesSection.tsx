'use client';

import { SegmentedTabs } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { percentSoFar, shareSoFar } from '../../../_ui/percent';
import { RetryButton } from '../../../_ui/StateActions';
import { CoursePicture } from '../../courses/_cover/CoursePicture';
import { scoresIn } from '../../courses/_scores/score-words';
import { Scores } from '../../courses/_scores/Scores';
import { ListCard } from '../_list/row-styles';
import { NO_COURSES } from '../_copy/people';
import { Bar, CourseLine, List, Name, Note, Share } from './course-styles';
import { splitCourses, type CourseTab, type SplitCourses } from './course-split';
import * as L from './layout';
import type { PersonCourseRow, PersonCoursesView } from './person-courses';
import { Small } from './styles';

const TITLE = 'Courses';
const PROBLEM = 'The courses could not be loaded.';
const PARTIAL = 'Some courses could not be loaded.';
const MORE = 'Only the newest courses are shown, so neither list is complete.';
const TABS: Readonly<Record<CourseTab, string>> = { todo: 'To do', done: 'Done' };
const NONE_IN: Readonly<Record<CourseTab, string>> = {
  todo: 'Nothing left to do.',
  done: 'No course is done yet.',
};
/** Where older courses were not read, all that is known of a list that is empty. */
const NONE_OF_NEWEST = 'None of their newest courses.';
const DRAFT = ', draft';
const RENEWING = ' · Renewing';
/** Older ones were not looked at, so it is not said that there are none. */
const NONE_FOUND = 'None of their newest enrollments are current. Older ones are not shown here.';
const STATE: Readonly<Record<PersonCourseRow['state'], string>> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
};
function CourseRow({ course }: { course: PersonCourseRow }): JSX.Element {
  const { title, state, renewing, share, scores, draft } = course;
  return (
    <CourseLine>
      <CoursePicture course={{ ...course, thumbnailUrl: null }} />
      <Name>
        {title}
        <Small>
          {STATE[state]}
          {renewing ? RENEWING : null}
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

const Said = ({ children }: { children: string }): JSX.Element => (
  <Note>
    <Small>{children}</Small>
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
      {view.interrupted ? <RetryNotice message={PARTIAL} /> : null}
      {view.more && !view.interrupted ? <Small>{MORE}</Small> : null}
    </>
  );
}

function RetryNotice({ message }: { message: string }): JSX.Element {
  return (
    <L.BlockHead>
      <Small role="status">{message}</Small>
      <RetryButton statusAlign="start" />
    </L.BlockHead>
  );
}

/** Why there is no list: they could not be read, or there are none. */
const noList = (view: PersonCoursesView): JSX.Element =>
  view.kind === 'problem' ? (
    <Note>
      <RetryNotice message={PROBLEM} />
    </Note>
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
