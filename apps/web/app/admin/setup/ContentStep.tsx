'use client';

import { useId, type CSSProperties, type JSX } from 'react';
import { CONTENT as C } from './copy';
import { Pick, Picks } from './pick-styles';
import { PHOTOS } from './picture';
import { StepFrame, type StepBase } from './StepFrame';
import { keepStart, NOTHING_KEPT, STARTS, type Kept, type Start } from './steps';
import { useSample } from './useSample';

export interface ContentStepProps extends Omit<StepBase, 'onSkip' | 'onNext'> {
  organisationId: string;
  start: Start;
  onStart: (start: Start) => void;
  onDone: (kept: Kept) => void;
}

const photoOf = (one: Start): CSSProperties => ({
  backgroundImage: `url("${PHOTOS[one].src}")`,
  backgroundPosition: PHOTOS[one].at,
});

/** The sample course, or one of their own: that one is made after setup, on the usual page. */
export function ContentStep(props: ContentStepProps): JSX.Element {
  const { organisationId, start, onStart, onDone, ...frame } = props;
  const group = useId();
  const sample = useSample(organisationId, (course, title) =>
    onDone({ start: 'sample', course, title }),
  );
  return (
    <StepFrame
      {...frame}
      onSkip={() => onDone(NOTHING_KEPT)}
      step="content"
      title={C.title}
      lead={C.lead}
      busy={sample.busy}
      problem={sample.problem}
      onSubmit={() => (start === 'sample' ? void sample.add() : onDone({ start, course: null }))}
    >
      <Picks role="radiogroup" aria-label={C.title}>
        {STARTS.map((one) => (
          <Pick key={one}>
            <i style={photoOf(one)} />
            <span>{C[one]}</span>
            <input
              type="radio"
              name={group}
              aria-label={C[one]}
              checked={start === one}
              disabled={sample.busy}
              onChange={() => {
                sample.clear();
                onStart(one);
                keepStart(one);
              }}
            />
          </Pick>
        ))}
      </Picks>
    </StepFrame>
  );
}
