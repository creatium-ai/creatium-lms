'use client';

import { ArrowRightIcon, CheckCircleIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { MyCourse } from '../../_api/my-course';
import { ActionLink } from '../../admin/_ui/parts';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { CourseNews } from '../_announcements/CourseNews';
import { EarnedBadges } from '../_certificates/EarnedBadges';
import { EarnedCertificate } from '../_certificates/EarnedCertificate';
import { accessOf } from '../_courses/access';
import { AndAccess } from '../_courses/AccessLine';
import { durationText, KIND_LABEL } from '../_courses/course-row';
import { LocalDate } from '../_courses/LocalDate';
import { AndDueDay } from '../_courses/DueDay';
import { dueOfCourse, type PathDue } from '../_courses/path-groups';
import { LessonNotes } from '../_notes/LessonNotes';
import { NoteMoments } from '../_notes/moments';
import { SurveyCard } from '../_survey/SurveyCard';
import { coursePath, MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import { FramedNews } from './AfterCourse';
import { ClosedNotice } from './ClosedNotice';
import { BackLink, canTryAgain, MidwayMessage, OpenFailed } from './CourseParts';
import { Description, DoneBanner, Outcome, Title, TitleRow } from './CourseView.styles';
import { OneLesson } from './Curriculum';
import { Under, useLessonFrame, useLessonParts, type LessonFrameProps } from './look';
import { Outcomes } from './Outcomes';
import { Column, Split } from './Outline.styles';
import { PLAYERS } from './players';
import { useCourse, type LivePlayable, type Playable } from './use-course';
import { YourGroups } from './YourGroups';
import { completedOn } from '../_courses/completed-on';

export interface CourseViewProps {
  course: MyCourse;
  paths: AuthPaths;
  /** The new tab of "Open the page" was sent back here: the page did not open. */
  openFailed?: boolean;
}

const TO_COURSES: LessonFrameProps['back'] = { title: MY_COURSES_TITLE, href: MY_COURSES_PATH };

const facts = ({ course }: Playable): string =>
  [
    course.addon?.name ?? (course.kind && KIND_LABEL[course.kind]),
    durationText(course.durationSeconds),
  ]
    .filter(Boolean)
    .join(' · ');

/** Announced when it appears, without moving focus: the learner may still be watching. */
function Completed({ course }: { course: Playable }): JSX.Element {
  const done = course.state === 'completed';
  const day = completedOn(course);
  return (
    <Outcome>
      <div role="status">
        {done ? (
          <DoneBanner>
            <CheckCircleIcon size={20} />
            <b>Course completed</b>
            {day === null ? null : (
              <span>
                on <LocalDate iso={day} />
              </span>
            )}
          </DoneBanner>
        ) : null}
      </div>
      {done ? (
        <ActionLink href={MY_COURSES_PATH}>
          Back to {MY_COURSES_TITLE}
          <ArrowRightIcon />
        </ActionLink>
      ) : null}
    </Outcome>
  );
}

/** Not for a course that was completed before it had any content: there is no lesson to name. */
function Beside({ course: { course, state, attempt } }: { course: Playable }): JSX.Element | null {
  const { id, title, kind, durationSeconds, addon } = course;
  return kind === null ? null : (
    <OneLesson
      lesson={{ title, kind, durationSeconds, addon, state, attempt }}
      href={coursePath(id)}
    />
  );
}

interface PageProps {
  course: Playable;
  due: PathDue | null;
  objectives: readonly string[] | undefined;
  /** The player. */
  children: ReactNode;
  notes: ReactNode;
  survey: ReactNode;
}

/** The player with its title and what it came to, and how far it is beside them. */
function Page({ course, due, objectives, children, notes, survey }: PageProps): JSX.Element {
  const parts = useLessonParts();
  return (
    <Split>
      <Column className={parts.column}>
        <BackLink lesson={course.course} />
        <CourseNews />
        {children}
        <TitleRow className={parts.titleRow}>
          <Title>
            <h1>{course.course.title}</h1>
            <p>
              {facts(course)}
              <AndDueDay due={due} />
              {/* Once it closed, the notice in place of the player says so. */}
              <AndAccess access={course.ended ? null : accessOf(course)} />
            </p>
          </Title>
        </TitleRow>
        {notes}
        <Completed course={course} />
        {survey}
        {course.course.description ? <Description>{course.course.description}</Description> : null}
        <Outcomes objectives={objectives} />
      </Column>
      {course.ended ? null : <Beside course={course} />}
    </Split>
  );
}

/** A course completed before it had content can show an award without a player. */
function playerFor(course: Playable) {
  const { kind } = course.course;
  return course.available && kind !== null ? PLAYERS[kind] : null;
}

/** While it is renewed the course is to do again, and the certificate it gave is still theirs. */
function Award({ course, opens }: { course: Playable; opens: boolean }): JSX.Element | null {
  const { state, renewing } = course;
  return state === 'completed' || renewing ? (
    <Under>
      <EarnedCertificate courseId={course.course.id} {...{ renewing, opens }} />
      <EarnedBadges courseId={course.course.id} />
    </Under>
  ) : null;
}

interface PlayedProps {
  live: LivePlayable;
  paths: AuthPaths;
  openFailed: boolean;
}

/** The player, or why there is none, with the certificate the course came to. */
function Played({ live, paths, openFailed }: PlayedProps): JSX.Element {
  const { course } = live;
  const Player = playerFor(course);
  const Frame = useLessonFrame();
  return (
    <>
      {openFailed && canTryAgain(course) ? <OpenFailed /> : null}
      {Player ? (
        <Player live={live} paths={paths} />
      ) : (
        <ClosedNotice endsAt={course.endsAt} ended={course.ended} />
      )}
      <Award course={course} opens={Player !== null} />
      {Frame ? <FramedNews /> : null}
    </>
  );
}

/** One course: what it is, how far the learner is, and the player for its kind. */
export function CourseView({ course: source, paths, openFailed = false }: CourseViewProps) {
  const live = useCourse(source);
  const Frame = useLessonFrame();
  if (live.midway !== null) {
    return <MidwayMessage midway={live.midway} paths={paths} endsAt={source.endsAt} />;
  }
  const { course } = live;
  const due = dueOfCourse(source, course.state === 'completed');
  const player = <Played live={live} paths={paths} openFailed={openFailed && course === source} />;
  const survey = (
    <>
      <YourGroups groups={source.groups} />
      <SurveyCard courseId={course.course.id} isDone={course.state === 'completed'} />
    </>
  );
  const notes = playerFor(course) ? <LessonNotes courseId={course.course.id} /> : null;
  const { title } = course.course;
  return (
    <NoteMoments>
      {Frame === null ? (
        <Page {...{ course, due, notes, survey }} objectives={source.course.objectives}>
          {player}
        </Page>
      ) : (
        <Frame {...{ title, due, notes }} lesson={course} back={TO_COURSES} after={survey}>
          {player}
        </Frame>
      )}
    </NoteMoments>
  );
}
