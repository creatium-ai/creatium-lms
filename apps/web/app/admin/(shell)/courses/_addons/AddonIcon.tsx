'use client';

import { styled } from '@mui/material/styles';
import type { ComponentProps, JSX } from 'react';
import { KindIcon } from '../_outline/KindIcon';
import type { LessonAddon } from './LessonAddons';

const Picture = styled('img')({ display: 'block', objectFit: 'contain' });

/** The picture from its file, or the sign of what the lesson is. Its name is always beside it. */
export const AddonIcon = ({
  addon,
  kind = 'lti',
  size = 18,
}: {
  addon?: Pick<LessonAddon, 'icon'>;
  kind?: ComponentProps<typeof KindIcon>['kind'];
  size?: number;
}): JSX.Element =>
  addon?.icon ? (
    <Picture src={addon.icon} alt="" width={size} height={size} />
  ) : (
    <KindIcon kind={kind} />
  );
