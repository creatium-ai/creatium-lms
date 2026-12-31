'use client';

import { shownModules, type PictureBody } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { STATE_COPY } from '../_copy/courses';
import { NOTHING_SHOWN } from '../_copy/reasons';
import { stateOfContents, type CourseState } from '../_course/model';
import { CoverAnswer } from '../_cover/CoverAnswer';
import { addressOf } from '../_cover/own-picture';
import type { Reading } from '../_cover/useReading';
import type { FormValues } from '../_form/course-form';
import { linesOf } from '../_form/objectives';
import type { Draft } from '../_modules/draft';
import { curriculumOfModules } from '../_outline/course-modules';
import { CourseOutline } from '../_outline/CourseOutline';
import { EditButton } from '../_outline/details-styles';
import { NEW_COPY as C } from './new-copy';
import { SaveAlert } from './NotSaved';
import type { Step } from './steps';
import type { SaveProblem } from './useSaveCourse';

export interface PreviewStepProps {
  values: FormValues;
  /** The person's own picture, when that is the chosen one. */
  picture: PictureBody | null;
  /** A file they chose, which may turn out only here to be no picture. */
  reading: Pick<Reading, 'answer'>;
  draft: Draft;
  failed: SaveProblem | null;
  isLive: boolean;
  go: (step: Step) => void;
}

const isWithoutLessons = (draft: Draft): boolean => draft.every(({ items }) => items.length === 0);

/** Where the new course stands: whether it could be published as it is here. */
export const stateOfDraft = (draft: Draft): Exclude<CourseState, 'published'> =>
  isWithoutLessons(shownModules(draft))
    ? 'no_content'
    : stateOfContents(draft.flatMap(({ items }) => items.map(({ content }) => content)));

/** Why the course cannot be published yet, if it cannot. */
const MISSING = { no_content: C.needsContent, needs_length: C.needsLength, ready: null } as const;

function whyNotYet(draft: Draft): string | null {
  const state = stateOfDraft(draft);
  return state === 'no_content' && !isWithoutLessons(draft) ? NOTHING_SHOWN : MISSING[state];
}

/** The last step: the course as learners will see it. */
export function PreviewStep(props: PreviewStepProps): JSX.Element {
  const { values, picture, reading, draft, failed, go, isLive } = props;
  const isEmpty = isWithoutLessons(draft);
  const reason = whyNotYet(draft);
  const statusInAlert = isLive && failed !== null;
  return (
    <>
      <SaveAlert failed={failed} published={statusInAlert} />
      <CoverAnswer answer={reading.answer} />
      {reason && !isLive ? <Notice tone="info">{reason}</Notice> : null}
      <CourseOutline
        title={values.title.trim()}
        description={values.description}
        objectives={linesOf(values.objectives).filter(Boolean)}
        category={values.category.trim() || null}
        cover={{ thumbnailUrl: addressOf(picture), coverPhoto: values.coverPhoto }}
        status={statusInAlert ? null : STATE_COPY[isLive ? 'published' : 'ready'].label}
        modules={isEmpty && draft.length === 1 ? [] : curriculumOfModules(shownModules(draft))}
        editContent={
          <EditButton type="button" onClick={() => go('content')}>
            {C.editContent}
          </EditButton>
        }
        edit={
          <EditButton type="button" onClick={() => go('details')}>
            {C.editDetails}
          </EditButton>
        }
      />
    </>
  );
}
