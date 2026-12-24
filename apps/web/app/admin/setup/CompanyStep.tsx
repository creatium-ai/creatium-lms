'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode, RefObject } from 'react';
import { STANDARD_LOOK } from '../../_brand/palette';
import { COMPANY as C } from './copy';
import { LmsPreview } from './LmsPreview';
import * as S from './setup-styles';
import { StepFrame, type StepFrameProps } from './StepFrame';

/** One field of the step. Without `onChange` it only says what was chosen. */
interface FieldState {
  value: string;
  maxLength?: number;
  wrong?: string | null;
  hint?: ReactNode;
  field?: RefObject<HTMLInputElement | null>;
  onChange?: (value: string) => void;
}

type Around = 'steps' | 'product' | 'heading' | 'busy' | 'busyLabel' | 'problem' | 'onBack';

export interface CompanyStepProps extends Pick<StepFrameProps, Around | 'onSkip' | 'onSubmit'> {
  name: FieldState;
  address: FieldState;
  person: string;
  firstName: string | null;
  /** The learner theme's own picture. */
  standard: string | null;
}

/** What both fields have in common. */
const drawn = ({ value, maxLength, wrong, hint, field, onChange }: FieldState, busy: boolean) => ({
  ref: field,
  size: 'lg' as const,
  value,
  maxLength,
  hint,
  readOnly: busy || !onChange,
  error: wrong ? <span role="alert">{wrong}</span> : undefined,
  onChange: (event: { target: { value: string } }) => onChange?.(event.target.value),
});

type PreviewProps = Pick<CompanyStepProps, 'person' | 'firstName' | 'standard'> & {
  company: string;
};

/** The LMS as it will be, before any color or logo was chosen. */
const Preview = ({ standard, ...who }: PreviewProps): JSX.Element => (
  <S.Side>
    <LmsPreview {...who} logo={null} look={STANDARD_LOOK} picture={standard} />
  </S.Side>
);

/** The first step of one more LMS: its name, and the address its people will use. */
export function CompanyStep(props: CompanyStepProps): JSX.Element {
  const { name, address, person, firstName, standard, ...frame } = props;
  const { busy } = frame;
  return (
    <StepFrame
      {...frame}
      step="company"
      title={C.title}
      lead={C.lead}
      side={
        <Preview {...{ person, firstName, standard }} company={name.value.trim() || C.example} />
      }
    >
      <S.Gap>
        <TextField
          {...drawn(name, busy)}
          label={C.name}
          placeholder={C.example}
          name="organization"
          autoComplete="off"
        />
        <TextField
          {...drawn(address, busy)}
          label={C.address}
          placeholder={C.addressExample}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </S.Gap>
    </StepFrame>
  );
}
