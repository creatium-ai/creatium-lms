'use client';

import { Button, ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MainStep } from '../_course/model';
import { FinishButtons } from './FinishButtons';
import * as F from './frame-styles';
import { LeaveNew, type Leaving } from './LeaveNew';
import { NEW_COPY as C } from './new-copy';
import { BAR } from '../../../_ui/useDoubleTapGuard';
import type { NewCourseState } from './useNewCourse';
import type { Finishing, Saving } from './useSaveCourse';

/** The first step's form, which its button submits from outside it. */
export const DETAILS_FORM_ID = 'new-course-details';

type Moving = Pick<NewCourseState, 'step' | 'go'>;

interface FinishProps extends Pick<Moving, 'go'> {
  isLive: boolean;
  main: MainStep;
  /** The picture the course is saved with is not ready yet. */
  isWaiting: boolean;
  saving: Saving | null;
  save: (how: Finishing) => Promise<void>;
}

function Finish({ main, isWaiting, saving, save, go, isLive }: FinishProps): JSX.Element {
  if (isLive) {
    return (
      <Button size="lg" loading={saving !== null || isWaiting} onClick={() => void save('draft')}>
        {C.saveLive}
      </Button>
    );
  }
  const canPublish = main === 'publish';
  return (
    <FinishButtons
      main={main}
      draft={{
        loading: saving === 'draft' || (isWaiting && !canPublish),
        disabled: saving === 'publish' || (isWaiting && canPublish),
        onClick: () => void save('draft'),
      }}
      publish={{
        loading: saving === 'publish' || isWaiting,
        disabled: saving === 'draft',
        onClick: () => void save('publish'),
      }}
      content={{ disabled: saving !== null, onClick: () => go('content') }}
    />
  );
}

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

export interface StepButtonsProps
  extends Omit<FinishProps, 'isWaiting' | 'go'>, Moving, Leaving, Pick<NewCourseState, 'reading'> {
  /** Nothing is in the course yet: the choices on the page are the way on. */
  isFirst: boolean;
}

function Onward(props: StepButtonsProps): JSX.Element | null {
  const { step, go, isFirst, main, reading, saving, save } = props;
  if (step === 'preview') {
    return (
      <Finish {...{ main, saving, save, go }} isLive={props.isLive} isWaiting={reading.isReading} />
    );
  }
  return isFirst ? null : <NextButton step={step} go={go} />;
}

/** Cancel or Back on the left; what comes next on the right. */
export function StepButtons(props: StepButtonsProps): JSX.Element {
  const { step, go, touched, courseId, forget, saving } = props;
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
        <Onward {...props} />
      </F.NextCell>
    </F.Buttons>
  );
}
