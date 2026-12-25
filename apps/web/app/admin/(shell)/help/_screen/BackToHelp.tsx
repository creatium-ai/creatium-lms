'use client';

import { ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { HELP_PATH } from '../../../_menu/settings-entries';
import { Back } from '../../../_ui/settings-styles';
import { TITLE } from './copy';

export const BackToHelp = (): JSX.Element => (
  <Back href={HELP_PATH}>
    <ChevronLeftIcon size={18} />
    {TITLE}
  </Back>
);
