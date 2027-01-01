'use client';

import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { KindIcon } from '../_outline/KindIcon';
import { KindTile } from '../_outline/outline-styles';
import { Soft } from '../_upload/styles';
import * as S from './file-styles';

interface CardProps {
  name: string;
  about?: string;
  /** Which part of the upload this is: focus comes to the name when the button that had it goes. */
  at: string;
  action?: ReactNode;
  children?: ReactNode;
}

/** The file that was chosen, and how far it is. */
export function FileCard({ name, about, at, action, children }: CardProps): JSX.Element {
  const title = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) {
      title.current?.focus();
    }
  }, [at]);
  return (
    <S.Card>
      <KindTile>
        <KindIcon kind="file" />
      </KindTile>
      <div>
        <S.Name ref={title} tabIndex={-1}>
          {name}
        </S.Name>
        {about ? <Soft>{about}</Soft> : null}
      </div>
      {action}
      {children}
    </S.Card>
  );
}
