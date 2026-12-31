'use client';

import { ChevronRightIcon } from '@open-lms/maker-ui';
import type { ComponentProps, JSX, ReactNode } from 'react';
import { Row } from './styles';

/** A row that only says what it is: nothing opens from it. */
export function PlainRow({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <Row as="div" data-plain>
      <span>{title}</span>
      {children}
    </Row>
  );
}

export function FieldRow({ title, children, ...props }: ComponentProps<'button'>) {
  return (
    <Row type="button" {...props}>
      <span>{title}</span>
      {children}
      <ChevronRightIcon size={16} />
    </Row>
  );
}
