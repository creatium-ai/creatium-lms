'use client';

import type { SurveyTexts } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { moreTextsAction } from './actions';
import { readableDate } from '../_course/model';
import { FEEDBACK_COPY as C } from './copy';
import * as S from './styles';

export interface TextAnswersProps {
  courseId: string;
  questionId: string;
  /** Null when the first page could not be read. */
  first: SurveyTexts | null;
}

const NONE: SurveyTexts = { items: [], nextCursor: null };

/** What people wrote, a page at a time. Without names they come in no order. */
export function TextAnswers({ courseId, questionId, first }: TextAnswersProps): JSX.Element {
  const [page, setPage] = useState(first ?? NONE);
  const [failed, setFailed] = useState(first === null);
  const [loading, setLoading] = useState(false);
  const cursor = page.nextCursor ?? undefined;
  const readMore = async (): Promise<void> => {
    setLoading(true);
    const more = await moreTextsAction({ courseId, questionId, cursor }).catch(() => null);
    setLoading(false);
    setFailed(!more?.ok);
    if (more?.ok) {
      setPage({ ...more.page, items: [...page.items, ...more.page.items] });
    }
  };
  return (
    <>
      <S.Texts>
        {page.items.map(({ text, by }, index) => (
          <li key={index}>
            {text}
            {by ? <small>{`${by.name}, ${readableDate(by.at)}`}</small> : null}
          </li>
        ))}
      </S.Texts>
      {failed ? (
        <Notice tone="warning" role="alert">
          {C.textsFailed}
        </Notice>
      ) : null}
      {failed || cursor !== undefined ? (
        <div>
          <Button variant="secondary" loading={loading} onClick={() => void readMore()}>
            {C.more}
          </Button>
        </div>
      ) : null}
    </>
  );
}
