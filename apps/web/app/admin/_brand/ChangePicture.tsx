'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { PencilIcon, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ChooseButton } from '../(shell)/brand/_screen/PictureButtons';

/** How white it is. Its words can then be read over a black picture, in every company's color. */
const WHITE = 90;

/** Small and see-through, so it can lie on any picture and still be read. */
export const onPicture = (theme: Theme): CSSObject => ({
  ...theme.typography.buttonMd,
  fontSize: 13,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  minHeight: 34,
  padding: '0 14px',
  border: `1px solid ${theme.maker.scale.paper.white}`,
  borderRadius: 8,
  background: `color-mix(in srgb, ${theme.maker.scale.paper.white} ${WHITE}%, transparent)`,
  backdropFilter: 'blur(14px)',
  color: theme.maker.scale.teal['700'],
  cursor: 'pointer',
  '&:hover': { background: theme.maker.scale.paper.white },
  '&:focus-visible': { outline: `3px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  [theme.breakpoints.down('md')]: { minHeight: 44 },
});

const Glass = styled('button')(({ theme }) => onPicture(theme));

export interface ChangePictureProps {
  label: string;
  /** Which picture, for a screen reader. */
  of?: string;
  busy: boolean;
  onFile: (file: File) => Promise<void>;
}

/** The one button on a picture that can be changed right where it is. */
export function ChangePicture({ label, of, busy, onFile }: ChangePictureProps): JSX.Element {
  const name = of === undefined ? label : `${label} ${of}`;
  return (
    <ChooseButton
      label={label}
      of={of}
      onFile={onFile}
      render={(choose, reading) => (
        <Glass type="button" aria-label={name} disabled={busy || reading} onClick={choose}>
          {busy || reading ? <Spinner /> : <PencilIcon size={14} />}
          {label}
        </Glass>
      )}
    />
  );
}
