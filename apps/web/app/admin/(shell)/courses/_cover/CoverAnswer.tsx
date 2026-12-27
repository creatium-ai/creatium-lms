'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import type { Reading } from './useReading';

/** What came of an uploaded file. It stays, so one that could not be read is never passed over. */
export function CoverAnswer({ answer }: Pick<Reading, 'answer'>): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  const last = useRef(answer);
  const problem = answer === 'chosen' ? null : answer;
  useEffect(() => {
    // Only a new answer: coming back to an old one leaves the page where it is.
    if (problem && last.current !== answer) {
      place.current?.scrollIntoView({ block: 'nearest' });
    }
    last.current = answer;
  }, [answer, problem]);
  return (
    <S.Answer ref={place} aria-live="assertive">
      {problem ? <Notice tone="warning">{C[problem]}</Notice> : null}
      {answer === 'chosen' ? <VisuallyHidden>{C.chosen}</VisuallyHidden> : null}
    </S.Answer>
  );
}
