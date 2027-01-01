'use client';

import { ChevronLeftIcon, IconButton } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useAddonOf } from '../../_addons/LessonAddons';
import { ADD_COPY as C, ADDON, TITLE } from './add-copy';
import * as S from './add-styles';
import { addonIdOf, type Choice } from './choices';
import type { Steps } from './useSteps';

const isTitled = (choice: Choice | null): choice is keyof typeof TITLE =>
  choice !== null && choice in TITLE;

/** What the dialog asks, or what is being added. */
export function Title({ steps: { title, choice } }: { steps: Steps }): JSX.Element {
  const addon = useAddonOf(addonIdOf(choice));
  const ours = isTitled(choice) ? TITLE[choice] : C.ask;
  return (
    <S.Title ref={title} tabIndex={-1}>
      {addon ? ADDON.title(addon.name) : ours}
    </S.Title>
  );
}

interface BackProps {
  onClick: () => void;
  /** An answer is awaited, and going back would miss it. */
  disabled: boolean;
}

export const Back = ({ onClick, disabled }: BackProps): JSX.Element => (
  <IconButton
    size="md"
    variant="secondary"
    aria-label={C.back}
    disabled={disabled}
    onClick={onClick}
  >
    <ChevronLeftIcon size={18} />
  </IconButton>
);
