'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { NEW_COPY, STEP_NAME, stepCount } from './new-copy';
import { STEPS, type Step } from './steps';
import * as S from './steps-styles';

export interface StepsProps {
  current: Step;
  onGo: (step: Step) => void;
  /** Nothing is in the course yet: that step was passed by, not done. */
  isEmpty?: boolean;
}

/** Where someone is in the three steps: links between them where there is room, words on a phone. */
export function Steps({ current, onGo, isEmpty = false }: StepsProps): JSX.Element {
  const at = STEPS.indexOf(current);
  const isSkipped = (step: Step, index: number) => isEmpty && step === 'content' && index < at;
  return (
    <S.Nav aria-label={NEW_COPY.steps}>
      <S.Wide>
        {STEPS.map((step, index) => (
          <li key={step}>
            <S.StepButton
              type="button"
              aria-current={step === current ? 'step' : undefined}
              data-reached={index <= at || undefined}
              data-skipped={isSkipped(step, index) || undefined}
              onClick={() => onGo(step)}
            >
              <span aria-hidden="true">
                {index < at && !isSkipped(step, index) ? <CheckIcon size={14} /> : index + 1}
              </span>
              <S.StepName>{STEP_NAME[step]}</S.StepName>
            </S.StepButton>
          </li>
        ))}
      </S.Wide>
      <S.Narrow>
        <p>
          <b>{STEP_NAME[current]}</b>
          <span>{stepCount(at + 1, STEPS.length)}</span>
        </p>
        <S.Bars aria-hidden="true">
          {STEPS.map((step, index) => (
            <i key={step} data-reached={(index <= at && !isSkipped(step, index)) || undefined} />
          ))}
        </S.Bars>
      </S.Narrow>
    </S.Nav>
  );
}
