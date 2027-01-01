'use client';

import { AlertIcon, EmptyState, Notice, PageHeader, SectionCard } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { ActionLink, Card, PageStack } from '../../../_ui/parts';
import { AssignedSection } from '../_assigned/AssignedSection';
import type { AssignedView } from '../_assigned/load';
import { COPY_COURSE } from '../_copy/copy';
import { notDownloaded } from '../_copy/course-file';
import { MARK_COPY, MISSING_COPY } from '../_copy/courses';
import { DELETE_COPY } from '../_copy/delete';
import { FeedbackSection } from '../_feedback/FeedbackSection';
import type { FeedbackView } from '../_feedback/load';
import { HandInsSection } from '../_hand-ins/HandInsSection';
import type { HandInsView } from '../_hand-ins/load';
import { LEARNERS_COPY } from '../_learners/learners-copy';
import { LearnersSection } from '../_learners/LearnersSection';
import type { LearnersView } from '../_learners/load';
import { CoursesProblem } from '../_list/CoursesProblem';
import { COURSES_PATH } from '../_list/list-state';
import { AI_KINDS } from '../_mayread/copy';
import type { MayReadView } from '../_mayread/load';
import { MayReadSection } from '../_mayread/MayReadSection';
import type { ModulesView } from '../_modules/load';
import type { ToolChoicesView } from '../_tool/load';
import type { Abilities } from './abilities';
import type { ConnectOffer } from '../../../../_mcp/offer';
import { CourseHero } from './CourseHero';
import { CourseNotices, Trail } from './CourseNotices';
import { CoursePanel } from './CoursePanel';
import { CourseTabs, type CourseTab } from './CourseTabs';
import { DetailsPanel, type DetailsPanelProps } from './DetailsPanel';
import type { CourseView } from './load';
import { coursePath, stateOf, type LearnerCounts } from './model';
import { contentsOf, knownOf, WHOLE } from './SavedOutline';
import * as S from './styles';
import { useCopyLink } from './useCopyLink';
import { useMarkOnce } from './useMarkOnce';
import { usePublish } from './usePublish';

/** Why the page was opened: after saving, or to enrol people straight away. */
export type Mark = 'added' | 'changed' | 'copied' | 'enrol' | null;

/** Said by the page for a course that is not there, whoever asks. */
export function MissingCourse({
  back = COURSES_PATH,
  title = MISSING_COPY.title,
}: {
  back?: string;
  title?: string;
}): JSX.Element {
  return (
    <PageStack>
      <PageHeader title={title} />
      <Card>
        <EmptyState
          icon={<AlertIcon />}
          title={MISSING_COPY.body}
          action={<ActionLink href={back}>{MISSING_COPY.back}</ActionLink>}
        />
      </Card>
    </PageStack>
  );
}

export interface CourseScreenProps extends Pick<DetailsPanelProps, 'catalog' | 'announcements'> {
  view: CourseView;
  /** What the course is made of. Left out where there is no course to show. */
  content?: ModulesView;
  /** Null where there is nothing to decide, or not by this person. */
  mayRead?: MayReadView | null;
  certificates?: DetailsPanelProps['certificates'];
  grades?: DetailsPanelProps['grades'];
  /** What it asks once it is finished, and what came of it. */
  feedback?: FeedbackView;
  /** Read only for a course that opens an outside tool. */
  tools?: ToolChoicesView;
  /** Left out for someone who may not change who gets the course. */
  assigned?: AssignedView | null;
  /** Null for someone who may not see who is enrolled. */
  learners: LearnersView | null;
  /** How many learners it has. Null or left out when that is not known. */
  counts?: LearnerCounts | null;
  /** The same number for a published course, which the page does not wait for. */
  learnerCount?: Promise<number | undefined>;
  /** What was handed in. Left out where the course has no assignment, or not for this person. */
  handIns?: HandInsView;
  /** The address asks for a later page of the learners or a filter, whether or not it could be read. */
  atLearners?: boolean;
  abilities: Abilities;
  mark: Mark;
  /** The code of a file that was asked for and is not there. */
  refusedFile?: string | null;
  /** Those that can change the course. Null or left out where there are none. */
  assistants?: ConnectOffer | null;
  /** The company's own address, for the link that is copied. */
  address?: string | null;
}

const isAi = ({ content }: Course): boolean => AI_KINDS.some((kind) => kind === content?.kind);

/** What was just done. A copied coach starts without what the first one may read of a learner. */
function MarkNotice({ mark, course }: { mark: Mark; course: Course }): JSX.Element | null {
  if (mark === 'added' && course.published) {
    return <Notice tone="info">{MARK_COPY.addedLive}</Notice>;
  }
  return mark === null || mark === 'enrol' ? null : (
    <Notice tone="info">
      {mark === 'copied' && course.published ? MARK_COPY.copiedLive : MARK_COPY[mark]}
      {mark === 'copied' && isAi(course) ? ` ${COPY_COURSE.readsNothing}` : null}
    </Notice>
  );
}

/** The browser asked for a file and got this page. */
function RefusedFile({ code }: { code: string | null }): JSX.Element | null {
  return code === null ? null : (
    <div role="alert">
      <Notice tone="warning">{notDownloaded(code)}</Notice>
    </div>
  );
}

type OneCourseProps = CourseScreenProps & {
  course: Course;
  onLeaving: (leaving: boolean) => void;
};

/** Who is enrolled, or who can say so. Enrolling is up on the picture once the course is published. */
function People({ course, learners, handIns, abilities, mark }: OneCourseProps): JSX.Element {
  return learners === null || learners.kind === 'missing' ? (
    <SectionCard title={LEARNERS_COPY.title}>
      <S.Standing>{LEARNERS_COPY.hidden}</S.Standing>
    </SectionCard>
  ) : (
    <LearnersSection
      course={{ id: course.id, title: course.title }}
      view={learners}
      base={coursePath(course.id)}
      abilities={course.published ? { ...abilities, enrol: false } : abilities}
      enrolNow={mark === 'enrol'}
    >
      {handIns === undefined ? null : <HandInsSection courseId={course.id} view={handIns} />}
    </LearnersSection>
  );
}

/** Enrolling, and a later page or a filter of the learners, open the page at its people. */
const firstTab = ({ mark, atLearners }: OneCourseProps): CourseTab =>
  mark === 'enrol' || atLearners ? 'people' : 'course';

/** How many learners it has, or will turn out to have. */
const numberOf = ({ learnerCount, counts }: CourseScreenProps) => learnerCount ?? counts?.learners;

/**
 * The number on the tab. That of the course leaves out people who were removed or deactivated, and
 * the list does not, so a list that is all here is counted itself.
 */
function peopleOf(props: CourseScreenProps): ReturnType<typeof numberOf> {
  const list = props.learners;
  if (list?.kind !== 'learners' || list.status !== 'all' || list.among) {
    return numberOf(props);
  }
  const isWhole = list.after === null && list.next === null;
  return isWhole ? list.rows.length : numberOf(props);
}

function Details(props: OneCourseProps & Pick<DetailsPanelProps, 'state' | 'content'>) {
  const { course, state, content, abilities, assigned } = props;
  const isKnown = assigned && assigned.kind !== 'missing';
  return (
    <DetailsPanel
      {...{ course, state, content, tools: props.tools }}
      canEdit={abilities.manageCourses}
      feedback={<FeedbackSection courseId={course.id} view={props.feedback} />}
      announcements={props.announcements}
      certificates={abilities.manageCourses ? props.certificates : null}
      grades={abilities.manageCourses ? props.grades : null}
      catalog={props.catalog}
      mayRead={<MayReadSection courseId={course.id} view={props.mayRead} />}
      assigned={
        isKnown ? (
          <AssignedSection courseId={course.id} view={assigned} canAssign={abilities.enrol} />
        ) : null
      }
    />
  );
}

function OneCourse(props: OneCourseProps): JSX.Element {
  const { course, content = WHOLE, counts, abilities, mark, refusedFile = null } = props;
  useMarkOnce(mark !== null || refusedFile !== null);
  const publishing = usePublish(course.id);
  const { copying, refused } = useCopyLink(course.id, props.address);
  const hasModules = course.moduleCounts !== undefined;
  const state = stateOf(course, hasModules ? contentsOf(content) : undefined);
  const shared = { course, state, content: knownOf(course, content) };
  return (
    <S.CoursePage>
      <S.Top>
        <Trail current={course.title} />
        <CourseNotices course={course} state={state} counts={counts}>
          <MarkNotice mark={mark} course={course} />
          <RefusedFile code={refusedFile} />
        </CourseNotices>
      </S.Top>
      <CourseHero
        {...{ course, state, abilities, copying, refused, publishing }}
        enrolNow={mark === 'enrol'}
        tools={props.tools}
        learners={numberOf(props)}
        onLeaving={props.onLeaving}
      />
      <CourseTabs
        first={firstTab(props)}
        learners={peopleOf(props)}
        course={
          <CoursePanel {...shared} objectives={course.objectives} assistants={props.assistants} />
        }
        people={<People {...props} />}
        details={<Details {...props} {...shared} />}
      />
    </S.CoursePage>
  );
}

/** One course's page: the course, or why there is none to show. */
export function CourseScreen(props: CourseScreenProps): JSX.Element {
  const { view, learners } = props;
  const [leaving, setLeaving] = useState(false);
  // Deleted between the two reads: the learners answer is the later one.
  if (view.kind === 'missing' || learners?.kind === 'missing') {
    return <MissingCourse title={leaving ? DELETE_COPY.gone : undefined} />;
  }
  if (view.kind === 'problem') {
    return (
      <PageStack>
        <PageHeader title="Course" breadcrumbs={<Trail current="Course" />} />
        <CoursesProblem problem={view.problem} />
      </PageStack>
    );
  }
  return <OneCourse {...props} course={view.course} onLeaving={setLeaving} />;
}
