'use client';

import { PRIOR_LEARNING_FILE_TYPES, PRIOR_LEARNING_LIMITS } from '@open-lms/contracts';
import { FileDrop } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { FILE, FORM } from './copy';

interface ProofFileProps {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
  error?: string;
}

/** Chooses the file of a certificate. It is looked at here first, and again by the API. */
export function ProofFile({ file, onChange, ...shown }: ProofFileProps): JSX.Element {
  return (
    <FileDrop
      {...shown}
      hint={FORM.fileHint}
      accept={PRIOR_LEARNING_FILE_TYPES.join(',')}
      maxBytes={PRIOR_LEARNING_LIMITS.fileBytes}
      messages={{ type: () => FILE.type, size: () => FILE.size }}
      value={file}
      onChange={onChange}
    />
  );
}
