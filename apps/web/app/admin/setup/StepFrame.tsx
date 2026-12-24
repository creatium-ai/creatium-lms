'use client';

import { Button, CheckIcon, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode, RefObject } from 'react';
import { BrandName, type EntryBrand } from '../_entry/BrandName';
import { VisuallyHidden } from '../_ui/parts';
import { TouchButton } from '../_ui/TouchButton';
import { BAR } from '../_ui/useDoubleTapGuard';
import { COPY as C, STEP_NAMES } from './copy';
import * as S from './setup-styles';
import * as T from './step-styles';
import type { Step } from './steps';

/** What every step gets from the page around it. */
export interface StepBase {
  product: EntryBrand;
  heading: RefObject<HTMLHeadingElement | null>;
  /** The steps of this setup, in order. */
  steps: readonly Step[];
  onBack: () => void;
  onSkip: () => void;
  onNext: () => void;
}

export interface StepFrameProps extends Omit<StepBase, 'onNext'> {
  step: Step;
  title: string;
  lead: string;
  next?: string;
  busy: boolean;
  busyLabel?: string;
  problem: ReactNode;
  side?: ReactNode;
  children: ReactNode;
  onSubmit: () => void;
}

function Steps({ steps, step }: Pick<StepFrameProps, 'steps' | 'step'>): JSX.Element {
  const current = steps.indexOf(step);
  return (
    <T.Steps aria-label={C.steps}>
      {steps.map((one, index) => (
        <li key={one} aria-current={index === current ? 'step' : undefined}>
          <i>
            {index < current ? (
              <>
                <CheckIcon size={15} strokeWidth={2} />
                <VisuallyHidden>{C.done}</VisuallyHidden>
              </>
            ) : (
              index + 1
            )}
          </i>
          <b>{STEP_NAMES[one]}</b>
        </li>
      ))}
    </T.Steps>
  );
}

function Header({ product, steps, step, busy, onSkip }: HeaderProps): JSX.Element {
  return (
    <S.Top>
      <T.Product>
        <BrandName {...product} markSize={25} />
      </T.Product>
      <Steps steps={steps} step={step} />
      <TouchButton variant="secondary" size="sm" disabled={busy} onClick={onSkip}>
        {C.skip}
      </TouchButton>
    </S.Top>
  );
}

type HeaderProps = Pick<StepFrameProps, 'product' | 'steps' | 'step' | 'busy' | 'onSkip'>;

function Ways({ busy, busyLabel, next, onBack }: StepFrameProps): JSX.Element {
  return (
    <S.Footer {...{ [BAR]: true }}>
      <Button variant="secondary" size="md" disabled={busy} onClick={onBack}>
        {C.back}
      </Button>
      <Button type="submit" size="md" loading={busy} busyLabel={busyLabel ?? C.saving}>
        {next ?? C.continue}
      </Button>
    </S.Footer>
  );
}

/** One step: where someone is, one question, and the two ways on. Nothing moves between steps. */
export function StepFrame(props: StepFrameProps): JSX.Element {
  const { heading, title, lead, busy, problem, side, onSubmit } = props;
  return (
    <S.Form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) {
          onSubmit();
        }
      }}
    >
      <Header {...props} />
      <S.Main>
        <S.Sheet data-side={side ? '' : undefined}>
          <S.Body>
            <S.Title ref={heading} tabIndex={-1}>
              {title}
            </S.Title>
            <S.Lead>{lead}</S.Lead>
            {props.children}
            <S.Alert role="alert">
              {problem ? <Notice tone="warning">{problem}</Notice> : null}
            </S.Alert>
          </S.Body>
          {side}
        </S.Sheet>
      </S.Main>
      <Ways {...props} />
    </S.Form>
  );
}
