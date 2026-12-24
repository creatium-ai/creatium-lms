'use client';

import { CloseIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink } from '../../../_ui/parts';
import { Exit } from './frame-styles';
import { NEW_COPY } from './new-copy';

/** Out of the steps of a course that is saved, to its own page. */
export function ExitLink({ href }: { href: string }): JSX.Element {
  return (
    <Exit as={ShellLink} {...{ href }} aria-label={NEW_COPY.close}>
      <CloseIcon size={18} />
    </Exit>
  );
}
