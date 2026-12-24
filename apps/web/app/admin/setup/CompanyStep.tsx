'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode, RefObject } from 'react';
import { COMPANY as C } from './copy';
import { LmsPreview, type LmsPreviewProps } from './LmsPreview';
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

type Shown = Pick<LmsPreviewProps, 'person' | 'firstName' | 'logo' | 'look' | 'picture'>;

export interface CompanyStepProps
  extends Pick<StepFrameProps, Around | 'onSkip' | 'onSubmit'>, Shown {
  name: FieldState;
  address: FieldState;
}

const NAME = {
  label: C.name,
  placeholder: C.example,
  name: 'organization',
  autoComplete: 'off',
} as const;
const ADDRESS = {
  label: C.address,
  placeholder: C.addressExample,
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
} as const;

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

/** The first step of one more LMS: its name, and the address its people will use. */
export function CompanyStep(props: CompanyStepProps): JSX.Element {
  const { name, address, person, firstName, logo, look, picture, ...frame } = props;
  const { busy } = frame;
  return (
    <StepFrame
      {...frame}
      step="company"
      title={C.title}
      lead={C.lead}
      side={
        <S.Side>
          <LmsPreview
            {...{ person, firstName, logo, look, picture }}
            company={name.value.trim() || C.example}
          />
        </S.Side>
      }
    >
      <S.Gap>
        <TextField {...drawn(name, busy)} {...NAME} />
        <TextField {...drawn(address, busy)} {...ADDRESS} />
      </S.Gap>
    </StepFrame>
  );
}
