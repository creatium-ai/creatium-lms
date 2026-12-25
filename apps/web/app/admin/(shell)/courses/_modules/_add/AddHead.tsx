'use client';

import { ChevronLeftIcon, IconButton } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ADD_COPY as C, TITLE } from './add-copy';
import * as S from './add-styles';
import type { Choice } from './choices';
import type { Steps } from './useSteps';

const titleOf = (choice: Choice | null): string =>
  choice === null || choice === 'page' ? C.ask : TITLE[choice];

/** What the open step is called. It takes the focus when a step has no first field. */
export const Title = ({ steps: { title, choice } }: { steps: Steps }): JSX.Element => (
  <S.Title ref={title} tabIndex={-1}>
    {titleOf(choice)}
  </S.Title>
);

export const Back = ({ onClick }: { onClick: () => void }): JSX.Element => (
  <IconButton size="md" variant="secondary" aria-label={C.back} onClick={onClick}>
    <ChevronLeftIcon size={18} />
  </IconButton>
);
