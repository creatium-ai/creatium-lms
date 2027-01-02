'use client';

import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { ActionLink, VisuallyHidden } from '../../../_ui/parts';
import { FROM_FILE } from '../_copy/course-file';
import { FROM_MOODLE } from '../_copy/moodle';
import { FROM_SPREADSHEET } from '../_copy/spreadsheet';
import { mainStepOf } from '../_course/model';
import { DetailFields } from '../_form/CourseFields';
import { FROM_FILE_PATH, FROM_MOODLE_PATH, SPREADSHEET_PATH } from '../_list/list-state';
import { isUntouched } from '../_modules/draft';
import { ContentHead } from './ContentHead';
import { ContentStep } from './ContentStep';
import { CoverCard } from './CoverCard';
import { FirstHead } from './FirstLesson';
import * as F from './frame-styles';
import { LeaveNew } from './LeaveNew';
import { NEW_COPY as C, STEP_NAME } from './new-copy';
import * as S from './new-styles';
import { PreviewStep, stateOfDraft } from './PreviewStep';
import { NoticedBody } from './RestoredNotice';
import { DETAILS_FORM_ID, StepButtons } from './StepButtons';
import { Steps } from './StepTrail';
import type { Step } from './steps';
import { useDoubleTapGuard } from '../../../_ui/useDoubleTapGuard';
import { useNewCourse, type NewCourseState } from './useNewCourse';
import { useSaveCourse } from './useSaveCourse';

interface CategoryProps {
  /** The categories in use, to choose from. */
  categories?: readonly string[];
}

interface NewCourseProps extends CategoryProps {
  /** Whose course it is, so nobody else gets it back. */
  owner: string;
}

interface TitleProps {
  at: RefObject<HTMLHeadingElement | null>;
}

type DetailsProps = TitleProps & CategoryProps & { course: NewCourseState };

function DetailsForm({ at, course, categories }: DetailsProps): JSX.Element {
  const { values, errors, set, go } = course;
  return (
    <S.FormCard>
      <S.DetailsHead>
        <div>
          <S.Title ref={at} tabIndex={-1}>
            {C.detailsTitle}
          </S.Title>
          <S.Lead>{C.detailsLead}</S.Lead>
        </div>
        <S.OtherWays>
          <ActionLink href={FROM_FILE_PATH}>{FROM_FILE}</ActionLink>
          <ActionLink href={FROM_MOODLE_PATH}>{FROM_MOODLE}</ActionLink>
          <ActionLink href={SPREADSHEET_PATH}>{FROM_SPREADSHEET}</ActionLink>
        </S.OtherWays>
      </S.DetailsHead>
      <form
        id={DETAILS_FORM_ID}
        noValidate
        aria-label={STEP_NAME.details}
        onSubmit={(event) => {
          event.preventDefault();
          go('content');
        }}
      >
        <S.Fields>
          <DetailFields {...{ values, errors, set, categories }} disabled={false} />
        </S.Fields>
      </form>
    </S.FormCard>
  );
}

function DetailsStep(props: DetailsProps): JSX.Element {
  return (
    <S.Details>
      <DetailsForm {...props} />
      <CoverCard {...props.course} />
    </S.Details>
  );
}

/**
 * Moves focus to the heading of a new step, and of the first question once it is back, so nobody is
 * left on a button that is gone.
 */
function useFocusOnStep(step: Step, isFirst: boolean): RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef({ step, isFirst });
  useEffect(() => {
    const before = shown.current;
    shown.current = { step, isFirst };
    if (before.step !== step || (isFirst && !before.isFirst)) {
      title.current?.focus();
    }
  }, [step, isFirst]);
  return title;
}

interface HeadingProps extends TitleProps {
  step: Step;
  title: string;
  isFirst: boolean;
}

/**
 * The second step asks what comes first, and is named after the course once something is in it. The
 * last has no heading in sight.
 */
function StepTitle({ at, step, title, isFirst }: HeadingProps): JSX.Element {
  if (isFirst) {
    return <FirstHead at={at} />;
  }
  return step === 'content' ? (
    <ContentHead at={at} title={title} />
  ) : (
    <VisuallyHidden>
      <h1 ref={at} tabIndex={-1}>
        {STEP_NAME[step]}
      </h1>
    </VisuallyHidden>
  );
}

/** A new course in three steps. Nothing is sent before the last one. */
export function NewCourse({ owner, categories }: NewCourseProps): JSX.Element {
  const course = useNewCourse(owner);
  const { step, values, picture, reading, edit } = course;
  const saved = useSaveCourse(course);
  const { save, saving, failed, isLive } = saved;
  const isFirst = step === 'content' && isUntouched(edit.draft);
  const title = useFocusOnStep(step, isFirst);
  const guard = useDoubleTapGuard(step);
  const main = mainStepOf(stateOfDraft(edit.draft));
  // While it is being saved, what was sent stays as it is.
  const go = (next: Step) => {
    if (saving === null) {
      course.go(next);
    }
  };
  return (
    <F.Frame data-step={step} data-first={isFirst || undefined} onClickCapture={guard}>
      <LeaveNew {...course} corner disabled={saving !== null} />
      <F.StepsCell>
        <Steps current={step} onGo={go} isEmpty={main === 'content'} />
      </F.StepsCell>
      <NoticedBody
        course={{ ...course, startAgain: saved.startAgain }}
        heading={title}
        saving={saving !== null}
        isLive={isLive}
      >
        {step === 'details' ? (
          <DetailsStep at={title} course={course} categories={categories} />
        ) : (
          <StepTitle at={title} title={values.title} {...{ step, isFirst }} />
        )}
        {step === 'content' ? <ContentStep {...{ course, saved }} /> : null}
        {step === 'preview' ? (
          <PreviewStep draft={edit.draft} {...{ values, picture, reading, failed, go, isLive }} />
        ) : null}
      </NoticedBody>
      <StepButtons {...course} {...{ go, saving, save, main, isFirst, isLive }} />
    </F.Frame>
  );
}
