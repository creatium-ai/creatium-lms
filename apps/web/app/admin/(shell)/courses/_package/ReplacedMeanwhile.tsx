'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { readableDate } from '../_course/model';
import type { Found } from './found';
import { PACKAGE_COPY as C } from './package-copy';
import * as S from './styles';
import type { Replaced } from './useReplacing';

const W = C.replaced;

interface Words {
  title: string;
  text: string;
}

function wordsFor(found: Found, fileName: string, gone: string): Words {
  const title = C.refused(fileName);
  switch (found.kind) {
    case 'now': {
      const { package: now } = found;
      const text = now ? W.now(now.title, readableDate(now.createdAt)) : W.none;
      return { title: W.nowTitle, text: `${text} ${W.kept(fileName)}` };
    }
    case 'gone':
      return { title, text: gone };
    case 'unread':
      return { title, text: W.unread };
    default:
      return { title, text: `${W.changed} ${W.kept(fileName)}` };
  }
}

export interface ReplacedMeanwhileProps extends Replaced {
  /** Said when there is no such place any more. */
  gone: string;
}

/** Someone else changed the package first: what is there now, and whether to replace that one. */
export function ReplacedMeanwhile(props: ReplacedMeanwhileProps): JSX.Element {
  const { fileName, found, gone, lookAgain, replace } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const isLooking = found.kind === 'looking';
  // What had focus is gone: the upload, or the button that was pressed.
  useEffect(() => {
    if (!isLooking) {
      heading.current?.focus();
    }
  }, [found, isLooking]);
  const { title, text } = wordsFor(found, fileName, gone);
  return (
    <Notice tone="warning">
      <S.RefusedTitle ref={heading} tabIndex={-1}>
        {title}
      </S.RefusedTitle>
      <S.Reason>{text}</S.Reason>
      {found.kind === 'now' ? (
        <S.Next>
          <Button onClick={replace}>{W.replace}</Button>
        </S.Next>
      ) : null}
      {found.kind === 'changed' || found.kind === 'unread' || isLooking ? (
        <S.Next>
          <Button loading={isLooking} onClick={lookAgain}>
            {W.look}
          </Button>
        </S.Next>
      ) : null}
    </Notice>
  );
}
