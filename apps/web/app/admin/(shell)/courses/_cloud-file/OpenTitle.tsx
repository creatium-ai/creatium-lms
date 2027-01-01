'use client';

import { useEffect, useRef, type JSX } from 'react';
import { Title } from './cloud-styles';

/** The name of what just opened. It takes the focus, as the button that opened it is gone. */
export function OpenTitle({ text }: { text: string }): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), [text]);
  return (
    <Title ref={title} tabIndex={-1}>
      {text}
    </Title>
  );
}
