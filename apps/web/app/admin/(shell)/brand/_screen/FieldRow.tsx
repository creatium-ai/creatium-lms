'use client';

import { ChevronRightIcon } from '@open-lms/maker-ui';
import type { ComponentProps } from 'react';
import { Row } from './styles';

export function FieldRow({ title, children, ...props }: ComponentProps<'button'>) {
  return (
    <Row type="button" {...props}>
      <span>{title}</span>
      {children}
      <ChevronRightIcon size={16} />
    </Row>
  );
}
