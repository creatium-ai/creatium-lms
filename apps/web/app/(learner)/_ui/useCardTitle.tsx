'use client';

import { Tooltip, useTextOverflow } from '@open-lms/maker-ui';
import type { ComponentProps, JSX } from 'react';
import styles from './card-title.module.css';

type Child = ComponentProps<typeof Tooltip>['children'];

/**
 * A title cut after two lines, shown in full only while it is cut: under the pointer on the title
 * itself, and on a link of the card only when the keyboard focuses it.
 */
export function useCardTitle<T extends HTMLElement>(title: string) {
  const { ref, overflowing } = useTextOverflow<T>(title, { lines: true });
  const tipped = (child: Child, hover: boolean): JSX.Element => (
    <Tooltip title={title} disabled={!overflowing} hover={hover}>
      {child}
    </Tooltip>
  );
  return {
    title: { ref, className: styles.title },
    onTitle: (child: Child) => tipped(child, true),
    onLink: (child: Child) => tipped(child, false),
  };
}
