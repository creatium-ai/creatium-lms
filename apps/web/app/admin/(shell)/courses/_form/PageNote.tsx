'use client';

import { styled } from '@mui/material/styles';
import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Typed } from './link-shown';
import { isPageForFile, PAGE_COPY as C } from './video-page';

/** Always there, so a screen reader hears the note when it arrives. Empty, it takes no room. */
const Said = styled('div')({ '&:empty': { position: 'absolute' } });

export interface PageNoteProps {
  values: Pick<Typed, 'kind' | 'url'>;
  /** The id of the address field, where focus goes once the button is gone. */
  addressId: string;
  disabled: boolean;
  /** Left out where the type is fixed. */
  onLink?: () => void;
}

/** Says that the address of a video file is that of a page, and offers to make it a link. */
export function PageNote({ values, addressId, disabled, onLink }: PageNoteProps): JSX.Element {
  const makeLink = () => {
    onLink?.();
    document.getElementById(addressId)?.focus();
  };
  const action = onLink ? (
    <Button variant="secondary" size="sm" disabled={disabled} onClick={makeLink}>
      {C.link}
    </Button>
  ) : undefined;
  return (
    <Said aria-live="polite">
      {isPageForFile(values) ? (
        <Notice tone="warning" action={action}>
          {C.note}
        </Notice>
      ) : null}
    </Said>
  );
}
