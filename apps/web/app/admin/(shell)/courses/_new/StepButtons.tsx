'use client';

import { Button, ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import * as F from './frame-styles';
import { LeaveNew, type Leaving } from './LeaveNew';
import { NEW_COPY as C } from './new-copy';
import { BAR } from '../../../_ui/useDoubleTapGuard';
import type { NewCourseState } from './useNewCourse';
import type { Finishing, Saving } from './useSaveCourse';

/** The first step's form, which its button submits from outside it. */
export const DETAILS_FORM_ID = 'new-course-details';

/** A button's words, and shorter ones for where two share a phone's width. */
export const words = ({ full, short }: { full: string; short: string }): ReactNode => (
  <>
    <F.Full>{full}</F.Full>
    <F.Short>{short}</F.Short>
  </>
);

interface FinishProps {
  canPublish: boolean;
  saving: Saving | null;
  save: (how: Finishing) => Promise<void>;
}

function Finish({ canPublish, saving, save }: FinishProps): JSX.Element {
  return (
    <>
      <Button
        size="lg"
        variant={canPublish ? 'secondary' : 'primary'}
        loading={saving === 'draft'}
        disabled={saving === 'publish'}
        onClick={() => void save('draft')}
      >
        {words(C.draft)}
      </Button>
      {canPublish ? (
        <Button
          size="lg"
          loading={saving === 'publish'}
          disabled={saving === 'draft'}
          onClick={() => void save('publish')}
        >
          {C.publish}
        </Button>
      ) : null}
    </>
  );
}

type Moving = Pick<NewCourseState, 'step' | 'go'>;

function BackButton({ step, go, busy }: Moving & { busy: boolean }): JSX.Element {
  return (
    <Button
      size="lg"
      variant="secondary"
      startIcon={<ChevronLeftIcon />}
      disabled={busy}
      onClick={() => go(step === 'preview' ? 'content' : 'details')}
    >
      {step === 'preview' ? <F.BackWord>{C.back}</F.BackWord> : C.back}
    </Button>
  );
}

function NextButton({ step, go }: Moving): JSX.Element {
  return step === 'details' ? (
    <Button key="details" size="lg" type="submit" form={DETAILS_FORM_ID}>
      {C.toContent}
    </Button>
  ) : (
    <Button key="content" size="lg" onClick={() => go('preview')}>
      {C.toPreview}
    </Button>
  );
}

export interface StepButtonsProps extends FinishProps, Moving, Leaving {}

/** Cancel or Back on the left; what comes next on the right. */
export function StepButtons(props: StepButtonsProps): JSX.Element {
  const { step, go, touched, courseId, forget, canPublish, saving, save } = props;
  return (
    <F.Buttons {...{ [BAR]: true }}>
      <F.BackCell>
        {step === 'details' ? (
          <LeaveNew {...{ touched, courseId, forget }} />
        ) : (
          <BackButton step={step} go={go} busy={saving !== null} />
        )}
      </F.BackCell>
      <F.NextCell>
        {step === 'preview' ? (
          <Finish canPublish={canPublish} saving={saving} save={save} />
        ) : (
          <NextButton step={step} go={go} />
        )}
      </F.NextCell>
    </F.Buttons>
  );
}
