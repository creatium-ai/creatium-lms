'use client';

import { ChevronLeftIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Fact } from '../../../../_ui/parts';
import { Back } from '../../../../_ui/settings-styles';
import * as C from '../_copy';

/** The top of one badge: the way back to all of them, its name and how it stands. */
export function BadgeTop({ title, fact }: { title: string; fact?: string }): JSX.Element {
  return (
    <PageHeader
      breadcrumbs={
        <Back href={C.BADGES_PATH}>
          <ChevronLeftIcon size={18} />
          {C.BADGES}
        </Back>
      }
      title={title}
      description={fact ? <Fact>{fact}</Fact> : undefined}
    />
  );
}
