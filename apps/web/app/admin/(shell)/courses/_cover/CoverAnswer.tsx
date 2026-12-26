'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { COVER_COPY, MAKING_PROBLEMS } from './cover-copy';
import * as S from './cover-styles';
import type { Making } from './useMaking';
import type { Reading } from './useReading';

const SAID = { ...COVER_COPY, ...MAKING_PROBLEMS } as const;

type Answer = Reading['answer'] | Making['answer'];

/** What came of an uploaded file, or of making a picture. It stays, so it is never passed over. */
export function CoverAnswer({ answer }: { answer: Answer }): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  const last = useRef(answer);
  const isWell = answer === 'chosen' || answer === 'made' || answer === 'preview';
  const problem = isWell ? null : answer;
  useEffect(() => {
    // Only a new answer: coming back to an old one leaves the page where it is.
    if (problem && last.current !== answer) {
      place.current?.scrollIntoView({ block: 'nearest' });
    }
    last.current = answer;
  }, [answer, problem]);
  return (
    <S.Answer ref={place} aria-live="assertive">
      {problem ? <Notice tone="warning">{SAID[problem]}</Notice> : null}
      {answer === 'preview' ? <Notice tone="info">{SAID.preview}</Notice> : null}
      {answer === 'chosen' || answer === 'made' ? (
        <VisuallyHidden>{SAID[answer]}</VisuallyHidden>
      ) : null}
    </S.Answer>
  );
}
