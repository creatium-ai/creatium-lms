'use client';

import type { JSX } from 'react';
import { Copyable } from '../_ui/Copyable';
import { CONNECT_STEPS, type ConnectFacts, type ConnectStep } from './connect-steps.data';
import * as S from './ConnectSteps.styles';

export interface ConnectStepsProps extends ConnectFacts {
  steps?: readonly ConnectStep[];
  /** `row`: beside each other where the screen has room for that. */
  layout?: 'list' | 'row';
}

interface StepProps {
  number: number;
  step: ConnectStep;
  facts: ConnectFacts;
}

function Step({ number, step, facts }: StepProps): JSX.Element {
  const { title, detail, copy } = step;
  return (
    <S.Step>
      <S.Number size={S.NUMBER_SIZE}>{number}</S.Number>
      <div>
        <S.Title>{title}</S.Title>
        <S.Detail>{detail(facts)}</S.Detail>
        {copy ? (
          <S.ToCopy>
            <Copyable value={copy.value(facts)} copy={copy.button} failed={copy.failed} />
          </S.ToCopy>
        ) : null}
      </div>
    </S.Step>
  );
}

/** How a person connects an assistant of their own, and what to ask of it then. */
export function ConnectSteps(props: ConnectStepsProps): JSX.Element {
  const { steps = CONNECT_STEPS, layout = 'list', ...facts } = props;
  return (
    <S.Steps data-layout={layout}>
      {steps.map((step, index) => (
        <Step key={step.title} number={index + 1} step={step} facts={facts} />
      ))}
    </S.Steps>
  );
}
